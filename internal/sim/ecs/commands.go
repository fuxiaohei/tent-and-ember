package ecs

import "errors"

// errDuplicateSpawn 同一批命令重复 spawn 同一实体（TS flush 的前置校验）。
var errDuplicateSpawn = errors.New("[ecs] 同一批命令重复 spawn 了同一个实体")

// CommandBuffer 是延迟命令缓冲（TS commands.ts 1:1）：spawn/despawn/insert/
// remove/addTag/removeTag 先进缓冲，直到 ApplyDeferred 或 tick 结束才落库。
// 同一 tick 里刚 spawn 的实体不会出现在此前的查询里，也不会出现半成品实体。

type commandOpKind int

const (
	opSpawn commandOpKind = iota
	opDespawn
	opInsert
	opRemove
	opAddTag
	opRemoveTag
)

type commandOp struct {
	kind    commandOpKind
	entity  Entity
	entries []Entry
	descs   []desc // remove 的组件 / addTag、removeTag 的标签
}

// FlushReport 是一次 flush 的计数（TS FlushReport）。
type FlushReport struct {
	Applied int
	Skipped int
}

// CommandBuffer 是命令缓冲。零值不可用，用 NewCommandBuffer。
type CommandBuffer struct {
	world    *World
	ops      []commandOp
	reserved map[Entity]struct{}
}

// NewCommandBuffer 创建绑定 world 的命令缓冲。
func NewCommandBuffer(world *World) *CommandBuffer {
	return &CommandBuffer{world: world, reserved: map[Entity]struct{}{}}
}

// Spawn 预分配实体并排入 spawn 命令；返回的句柄立即可用（但实体尚不可查询）。
func (b *CommandBuffer) Spawn(entries ...Entry) Entity {
	entity := b.world.Reserve()
	b.reserved[entity] = struct{}{}
	b.ops = append(b.ops, commandOp{kind: opSpawn, entity: entity, entries: append([]Entry(nil), entries...)})
	return entity
}

// Despawn 排入销毁命令。
func (b *CommandBuffer) Despawn(entity Entity) {
	b.ops = append(b.ops, commandOp{kind: opDespawn, entity: entity})
}

// Insert 排入组件插入/覆盖命令。
func (b *CommandBuffer) Insert(entity Entity, entries ...Entry) {
	b.ops = append(b.ops, commandOp{kind: opInsert, entity: entity, entries: append([]Entry(nil), entries...)})
}

// Remove 排入组件移除命令。
func (b *CommandBuffer) Remove(entity Entity, components ...Filter) {
	b.ops = append(b.ops, commandOp{kind: opRemove, entity: entity, descs: filterDescs(components)})
}

// AddTag 排入标签添加命令。
func (b *CommandBuffer) AddTag(entity Entity, tags ...Filter) {
	b.ops = append(b.ops, commandOp{kind: opAddTag, entity: entity, descs: filterDescs(tags)})
}

// RemoveTag 排入标签移除命令。
func (b *CommandBuffer) RemoveTag(entity Entity, tags ...Filter) {
	b.ops = append(b.ops, commandOp{kind: opRemoveTag, entity: entity, descs: filterDescs(tags)})
}

// Flush 应用缓冲命令。先全量校验所有 spawn，再统一写入：避免第一条命令已落库、
// 后一条才报错留下半批状态（TS flush 1:1）。返回计数；校验失败返回 error 且
// 不保证已应用（调用方应 Discard 后按帧失败处理）。
func (b *CommandBuffer) Flush() (FlushReport, error) {
	// 先校验所有 spawn。
	spawning := map[Entity]struct{}{}
	for _, op := range b.ops {
		if op.kind != opSpawn {
			continue
		}
		if _, ok := spawning[op.entity]; ok {
			return FlushReport{}, errDuplicateSpawn
		}
		spawning[op.entity] = struct{}{}
		if err := b.world.ValidateSpawn(op.entity, op.entries); err != nil {
			return FlushReport{}, err
		}
	}

	report := FlushReport{}
	for _, op := range b.ops {
		switch op.kind {
		case opSpawn:
			if err := b.world.CommitSpawn(op.entity, op.entries); err != nil {
				return report, err
			}
			delete(b.reserved, op.entity)
			report.Applied++
		case opDespawn:
			switch {
			case b.world.IsAlive(op.entity):
				b.world.Despawn(op.entity)
				report.Applied++
			default:
				if _, reserved := b.reserved[op.entity]; reserved {
					b.world.CancelReserved(op.entity)
					delete(b.reserved, op.entity)
				}
				report.Skipped++
			}
		case opInsert:
			if !b.world.IsAlive(op.entity) {
				report.Skipped++
				continue
			}
			for _, entry := range op.entries {
				if err := b.world.Set(op.entity, entry.componentFilter(), entry.value); err != nil {
					return report, err
				}
			}
			report.Applied++
		case opRemove:
			if !b.world.IsAlive(op.entity) {
				report.Skipped++
				continue
			}
			for _, d := range op.descs {
				b.world.Remove(op.entity, descFilter{d})
			}
			report.Applied++
		case opAddTag:
			if !b.world.IsAlive(op.entity) {
				report.Skipped++
				continue
			}
			for _, d := range op.descs {
				if err := b.world.AddTag(op.entity, descFilter{d}); err != nil {
					return report, err
				}
			}
			report.Applied++
		case opRemoveTag:
			if !b.world.IsAlive(op.entity) {
				report.Skipped++
				continue
			}
			for _, d := range op.descs {
				b.world.RemoveTag(op.entity, descFilter{d})
			}
			report.Applied++
		}
	}
	b.ops = nil
	b.reserved = map[Entity]struct{}{}
	return report, nil
}

// Discard 丢弃尚未应用的命令，并让预分配实体句柄失效（系统失败回滚用）。
func (b *CommandBuffer) Discard() {
	for entity := range b.reserved {
		b.world.CancelReserved(entity)
	}
	b.ops = nil
	b.reserved = map[Entity]struct{}{}
}

// Absorb 把 other 的命令并入本缓冲（系统成功后并入 tick 全局缓冲）。
func (b *CommandBuffer) Absorb(other *CommandBuffer) {
	b.ops = append(b.ops, other.ops...)
	for entity := range other.reserved {
		b.reserved[entity] = struct{}{}
	}
	other.ops = nil
	other.reserved = map[Entity]struct{}{}
}

// Size 返回缓冲中的命令数。
func (b *CommandBuffer) Size() int { return len(b.ops) }

// descFilter 把内部描述符包回 Filter（同 id 同描述符的场景下无损）。
type descFilter struct{ d desc }

func (f descFilter) toDesc() desc { return f.d }

// componentFilter 把条目描述符包回 Filter。
func (e Entry) componentFilter() Filter { return descFilter{e.desc} }
