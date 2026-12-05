package ecs

// Entity 是实体句柄：generation*ENTITY_STRIDE + index。
// 用算术而不是位运算，与 TS 完全一致（generation 可能超过 32 位）。
// 低 INDEX_BITS 位是索引；索引复用后旧句柄因 generation 不同自动失效。
type Entity uint64

const (
	indexBits    = 20
	indexMask    = 1<<indexBits - 1
	entityStride = 1 << indexBits
)

// EntityIndex 返回实体句柄的索引部分。
func EntityIndex(e Entity) uint64 { return uint64(e) % entityStride }

// EntityGeneration 返回实体句柄的世代。
func EntityGeneration(e Entity) uint64 { return uint64(e) / entityStride }

// ReadCell 是只读组件/资源单元格（对应 TS 的 DeepReadonly 视图）。
type ReadCell[T any] interface {
	Get() T
}

// WriteCell 是可写单元格：写入走方法，读取仍是只读约定。
type WriteCell[T any] interface {
	ReadCell[T]
	Set(value T)
	Update(update func(current T) T)
}
