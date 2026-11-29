// ECS 核心库测试：World / Query、Commands / Schedule、Resources / Events / Services、Clock。

import { describe, expect, it } from 'vitest'
import { Clock, Component, Resource, Runtime, Service, System, Tag, World, applyDeferred, commandPermissions, despawns, event, inserts, removes, failure, query, read, readEvent, schedule, service, spawns, tags, thisTick, write, writeEvent, writeResource } from '@src/ecs'

// ==== 核心类型 ====

const Position = Component<{ x: number; y: number }>()('Test/Position')
const Health = Component<number>()('Test/Health')
const Player = Tag('Test/Player')
const Enemy = Tag('Test/Enemy')
const Mana = Resource<number>()('Test/Mana')
const Damage = event<{ amount: number }>()('Test/Damage')

const AllPositions = query({
  selection: { position: read(Position), health: read(Health) },
})

describe('World / Query', () => {
  it('spawn 后能查询到实体与组件；write 单元格可以更新', () => {
    const world = new World()
    const older = world.spawn([Position, { x: 2, y: 0 }], [Health, 5])
    const newer = world.spawn([Position, { x: 1, y: 0 }], [Health, 7])

    const matches = [...world.query(AllPositions).each()]
    expect(matches.map((match) => match.entity)).toEqual([older, newer])
    expect(matches[0].data.position.get()).toEqual({ x: 2, y: 0 })
    expect(matches[0].data.health.get()).toBe(5)
    expect(world.query(AllPositions).count()).toBe(2)

    // write 单元格可以更新
    const writeWorld = new World()
    writeWorld.spawn([Position, { x: 0, y: 0 }], [Health, 1])
    const writable = query({ selection: { position: write(Position) } })
    for (const match of writeWorld.query(writable).each()) {
      match.data.position.update((position) => ({ x: position.x + 3, y: position.y }))
    }
    expect([...writeWorld.query(AllPositions).each()][0].data.position.get().x).toBe(3)
  })

  it('structureVersion 只在结构变化时 +1，普通值写入只 +version', () => {
    const world = new World()
    const entity = world.spawn([Position, { x: 0, y: 0 }], [Health, 1])
    const structure = world.structureVersion
    const version = world.version

    world.set(entity, Position, { x: 1, y: 0 })
    expect(world.structureVersion).toBe(structure)
    expect(world.version).toBe(version + 1)

    world.addTag(entity, Player)
    expect(world.structureVersion).toBe(structure + 1)
    world.addTag(entity, Enemy)
    expect(world.structureVersion).toBe(structure + 2)
  })

  it('with / without 过滤标签与组件', () => {
    const world = new World()
    const player = world.spawn([Position, { x: 0, y: 0 }], [Health, 3])
    world.addTag(player, Player)
    const enemy = world.spawn([Position, { x: 9, y: 0 }], [Health, 3])
    world.addTag(enemy, Enemy)
    world.spawn([Position, { x: 5, y: 0 }])

    const playersWithoutHealth = query({
      selection: { position: read(Position) },
      with: [Player],
      without: [Health],
    })
    expect(world.query(playersWithoutHealth).count()).toBe(0)

    const enemies = query({ selection: { position: read(Position) }, with: [Enemy] })
    expect([...world.query(enemies).each()].map((match) => match.entity)).toEqual([enemy])

    const campers = query({ selection: { position: read(Position) }, without: [Player, Enemy] })
    expect(world.query(campers).count()).toBe(1)
  })

  it('with 与 without 同时包含同一 id 时直接报错', () => {
    const world = new World()
    const broken = query({
      selection: { position: read(Position) },
      with: [Player],
      without: [Player],
    })
    expect(() => [...world.query(broken).each()]).toThrow(/同时出现在 with 和 without/)
  })

  it('despawn 后旧句柄失效，索引复用也不会复活旧实体', () => {
    const world = new World()
    const old = world.spawn([Position, { x: 0, y: 0 }])
    expect(world.despawn(old)).toBe(true)
    expect(world.isAlive(old)).toBe(false)

    const fresh = world.spawn([Position, { x: 1, y: 0 }])
    expect(fresh).not.toBe(old)
    expect(world.isAlive(old)).toBe(false)
    expect(world.isAlive(fresh)).toBe(true)
    expect(world.query(AllPositions).count()).toBe(0)
  })
})

describe('Commands / Schedule', () => {
  it('spawn 的命令在 applyDeferred 之前对查询不可见', () => {
    const runtime = Runtime.make()

    let before = -1
    let after = -1
    const Spawner = System(
      'Test/Spawner',
      {
        queries: { all: AllPositions },
        commands: commandPermissions(spawns(Position, Health)),
      },
      ({ queries, commands }) => {
        before = queries.all.count()
        commands.spawn([Position, { x: 0, y: 0 }], [Health, 1])
        after = queries.all.count()
      },
    )

    let visibleAfterDeferred = -1
    const Check = System('Test/Check', { queries: { all: AllPositions } }, ({ queries }) => {
      visibleAfterDeferred = queries.all.count()
    })

    const result = runtime.tick(schedule(Spawner, Check, applyDeferred(), Check))
    expect(result.ok).toBe(true)
    expect(before).toBe(0)
    expect(after).toBe(0)
    expect(visibleAfterDeferred).toBe(1)
    expect(runtime.world.entityCount).toBe(1)
  })

  it('系统失败：本系统回滚、前面成功系统的写入保留；rollbackFrame 开启时整帧回滚', () => {
    const runtime = Runtime.make({ resources: [[Mana, 10]] })
    const entity = runtime.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])

    let readValue = -1
    const Bad = System(
      'Test/Bad',
      {
        queries: { targets: query({ selection: { health: write(Health) } }) },
        resources: { mana: writeResource(Mana) },
        events: { damage: writeEvent(Damage) },
        commands: commandPermissions(spawns(Position)),
      },
      ({ queries, resources, events, commands }) => {
        readValue = resources.mana.get()
        for (const match of queries.targets.each()) match.data.health.set(0)
        resources.mana.set(0)
        events.damage.emit({ amount: 99 })
        commands.spawn([Position, { x: 5, y: 5 }])
        return failure('boom' as const)
      },
    )

    const result = runtime.tick(schedule(Bad))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toEqual({ kind: 'system', system: 'Test/Bad', error: 'boom' })
    }
    expect(readValue).toBe(10)
    expect(runtime.world.get(entity, Health)).toBe(10)
    expect(runtime.getResource(Mana)).toBe(10)
    expect(runtime.world.entityCount).toBe(1)

    let seen = -1
    const Reader = System(
      'Test/Reader',
      { events: { damage: readEvent(Damage) } },
      ({ events }) => {
        seen = events.damage.all().length
      },
    )
    runtime.tick(schedule(Reader))
    expect(seen).toBe(0)

    // 抛异常走同一条回滚：前面成功系统的写入保留，本系统的写入撤掉
    const thrown = Runtime.make()
    const target = thrown.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])
    const Good = System(
      'Test/Good',
      { queries: { targets: query({ selection: { position: write(Position) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.position.set({ x: 8, y: 0 })
      },
    )
    const Throw = System(
      'Test/Throw',
      { queries: { targets: query({ selection: { health: write(Health) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.health.set(1)
        throw new Error('unexpected')
      },
    )
    expect(thrown.tick(schedule(Good, Throw)).ok).toBe(false)
    expect(thrown.world.get(target, Position)).toEqual({ x: 8, y: 0 })
    expect(thrown.world.get(target, Health)).toBe(10)

    // rollbackFrame 开启时，后续系统失败会回滚前面成功系统的写入
    const frameRuntime = Runtime.make({ rollbackFrame: true })
    const frameEntity = frameRuntime.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])

    const FrameGood = System(
      'Test/FrameGood',
      { queries: { targets: query({ selection: { position: write(Position) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.position.set({ x: 8, y: 0 })
      },
    )
    const FrameThrow = System(
      'Test/FrameThrow',
      { queries: { targets: query({ selection: { health: write(Health) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.health.set(1)
        throw new Error('frame boom')
      },
    )

    const frameResult = frameRuntime.tick(schedule(FrameGood, FrameThrow))
    expect(frameResult.ok).toBe(false)
    expect(frameRuntime.world.get(frameEntity, Position)).toEqual({ x: 0, y: 0 })
    expect(frameRuntime.world.get(frameEntity, Health)).toBe(10)
  })

  it('整帧失败：已 emit 的事件顺延到下一个成功的帧，不重复递送', () => {
    const marker = event<{ value: number }>()('Test/PendingEvent')
    const runtime = Runtime.make({ rollbackFrame: true })

    const Emit = System(
      'Test/PendingEmit',
      { events: { marker: writeEvent(marker) } },
      ({ events }) => events.marker.emit({ value: 1 }),
    )
    const Boom = System('Test/PendingBoom', {}, () => {
      throw new Error('frame boom')
    })
    const seen: number[] = []
    const Consume = System(
      'Test/PendingConsume',
      { events: { marker: thisTick(readEvent(marker)) } },
      ({ events }) => {
        seen.push(events.marker.all().length)
      },
    )

    // 第一帧：事件 emit 了、整帧随后失败
    expect(runtime.tick(schedule(Emit, Boom)).ok).toBe(false)

    // 下一帧：事件补进本帧批次，thisTick 读者看得到
    expect(runtime.tick(schedule(Emit, Consume)).ok).toBe(true)
    expect(seen).toEqual([2])

    // 再下一帧不再递送上一帧的事件
    expect(runtime.tick(schedule(Emit, Consume)).ok).toBe(true)
    expect(seen).toEqual([2, 1])
  })

  it('执行 despawn 命令；命令落库失败时不留半成品实体', () => {
    const runtime = Runtime.make()
    const doomed = runtime.world.spawn([Position, { x: 0, y: 0 }])
    const ghost = runtime.world.spawn([Position, { x: 1, y: 0 }])
    runtime.world.despawn(ghost)

    const Killer = System(
      'Test/Killer',
      {
        queries: { all: query({ selection: { position: read(Position) } }) },
        commands: commandPermissions(despawns(Position)),
      },
      ({ queries, commands }) => {
        for (const match of queries.all.each()) commands.despawn(match.entity)
        commands.despawn(ghost)
      },
    )

    const result = runtime.tick(schedule(Killer))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.skippedCommands).toBe(1)
    expect(runtime.world.isAlive(doomed)).toBe(false)

    // 命令落库失败（同一实体重复组件）：返回 commands 失败，不留下半成品实体
    const failRuntime = Runtime.make()
    const Duplicate = System(
      'Test/Duplicate',
      { commands: commandPermissions(spawns(Position)) },
      ({ commands }) => {
        // 前一条合法、后一条重复组件：整批应先校验再落库，不能留下前一条
        commands.spawn([Position, { x: 2, y: 2 }])
        commands.spawn([Position, { x: 0, y: 0 }], [Position, { x: 1, y: 1 }])
      },
    )

    const failResult = failRuntime.tick(schedule(Duplicate))
    expect(failResult.ok).toBe(false)
    if (!failResult.ok) expect(failResult.error.kind).toBe('commands')
    expect(failRuntime.world.entityCount).toBe(0)
    expect([...failRuntime.world.query(AllPositions).each()]).toHaveLength(0)
  })

  it('调度中途 applyDeferred 失败也算整帧失败：回滚已写、事件顺延', () => {
    const Ping = event<number>()('Test/FlushPing')
    const runtime = Runtime.make({ rollbackFrame: true })
    const entity = runtime.world.spawn([Position, { x: 0, y: 0 }])

    const Write = System(
      'Test/WriteThenPing',
      {
        queries: { all: query({ selection: { position: write(Position) } }) },
        events: { ping: writeEvent(Ping) },
      },
      ({ queries, events }) => {
        for (const match of queries.all.each()) match.data.position.set({ x: 9, y: 0 })
        events.ping.emit(1)
      },
    )
    const BadFlush = System(
      'Test/BadFlush',
      { commands: commandPermissions(spawns(Position)) },
      ({ commands }) => {
        commands.spawn([Position, { x: 0, y: 0 }], [Position, { x: 1, y: 1 }])
      },
    )

    const result = runtime.tick(schedule(Write, BadFlush, applyDeferred()))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.kind).toBe('commands')
    // 整帧回滚：前面系统写的组件不留在世界里
    expect(runtime.world.get(entity, Position)).toEqual({ x: 0, y: 0 })
    // 本帧事件还没发布；下一个成功的帧才顺延出来
    expect(runtime.events(Ping)).toEqual([])
    expect(runtime.tick(schedule()).ok).toBe(true)
    expect(runtime.events(Ping)).toEqual([1])
  })

  it('标签命令：声明 tags(...) 后延迟生效；未声明则运行时拒绝', () => {
    const runtime = Runtime.make()
    const entity = runtime.world.spawn([Position, { x: 0, y: 0 }])
    const Players = query({ selection: { position: read(Position) }, with: [Player] })
    const structure = runtime.world.structureVersion
    const seen: number[] = []

    const Add = System(
      'Test/AddTag',
      {
        queries: { all: query({ selection: { position: read(Position) } }) },
        commands: commandPermissions(tags(Player)),
      },
      ({ queries, commands }) => {
        for (const match of queries.all.each()) commands.addTag(match.entity, Player)
      },
    )
    const Count = System('Test/CountPlayers', { queries: { players: Players } }, ({ queries }) => {
      seen.push(queries.players.count())
    })

    expect(runtime.tick(schedule(Add, Count, applyDeferred(), Count)).ok).toBe(true)
    // 同一 tick 里看不见，applyDeferred 之后才看得见
    expect(seen).toEqual([0, 1])
    expect(runtime.world.structureVersion).toBe(structure + 1)

    const Remove = System(
      'Test/RemoveTag',
      {
        queries: { players: Players },
        commands: commandPermissions(tags(Player)),
      },
      ({ queries, commands }) => {
        for (const match of queries.players.each()) commands.removeTag(match.entity, Player)
      },
    )
    expect(runtime.tick(schedule(Remove)).ok).toBe(true)
    expect(runtime.world.hasTag(entity, Player)).toBe(false)
    expect(runtime.world.structureVersion).toBe(structure + 2)

    const Forbidden = System(
      'Test/ForbiddenTag',
      {
        queries: { all: query({ selection: { position: read(Position) } }) },
        commands: commandPermissions(),
      },
      ({ queries, commands }) => {
        // @ts-expect-error 没声明 tags(...) 时类型就不允许
        for (const match of queries.all.each()) commands.addTag(match.entity, Player)
      },
    )
    expect(runtime.tick(schedule(Forbidden)).ok).toBe(false)
  })

  it('insert / remove 命令在 applyDeferred 后生效', () => {
    const runtime = Runtime.make()
    const entity = runtime.world.spawn([Position, { x: 2, y: 3 }])

    const Swap = System(
      'Test/Swap',
      {
        queries: { all: query({ selection: { position: read(Position) } }) },
        commands: commandPermissions(inserts(Health), removes(Position)),
      },
      ({ queries, commands }) => {
        for (const match of queries.all.each()) {
          commands.insert(match.entity, [Health, 5])
          commands.remove(match.entity, Position)
        }
      },
    )

    expect(runtime.tick(schedule(Swap)).ok).toBe(true)
    expect(runtime.world.get(entity, Health)).toBe(5)
    expect(runtime.world.has(entity, Position)).toBe(false)
    expect([...runtime.world.query(AllPositions).each()]).toHaveLength(0)
  })

  it('组件未在命令权限中声明时，运行时也会拒绝', () => {
    const runtime = Runtime.make()
    const BadSpawn = System(
      'Test/BadSpawn',
      { commands: commandPermissions(spawns(Position)) },
      ({ commands }) => {
        // 用 any 绕过类型检查，模拟 JS / 动态代码
        const forged = commands as unknown as {
          spawn(...entries: readonly (readonly [unknown, unknown])[]): number
        }
        forged.spawn([Health, 3])
      },
    )
    const result = runtime.tick(schedule(BadSpawn))
    expect(result.ok).toBe(false)
    if (!result.ok && result.error.kind === 'system') {
      expect(String(result.error.error)).toContain('未在 spawns 权限中声明')
    }
  })
})

describe('Resources / Events / Services', () => {
  it('缺少资源或服务时 tick 返回 requirement，不执行系统', () => {
    const Audio = Service<{ play(name: string): string }>()('Test/Audio')
    let ran = false
    const NeedAudio = System(
      'Test/NeedAudio',
      { services: { audio: service(Audio) } },
      () => {
        ran = true
      },
    )
    const runtime = Runtime.make()
    const result = runtime.tick(schedule(NeedAudio))
    expect(result.ok).toBe(false)
    if (!result.ok && result.error.kind === 'requirement') {
      expect(result.error.requirement).toContain('Test/Audio')
    }
    expect(ran).toBe(false)
  })

  it('readEvent 读上一 tick / 本 tick；宿主读到上一帧，失败帧顺延', () => {
    const runtime = Runtime.make()
    let previous = -1
    let current = -1

    const Writer = System(
      'Test/Writer',
      { events: { damage: writeEvent(Damage) } },
      ({ events }) => {
        events.damage.emit({ amount: 3 })
      },
    )
    const CurrentReader = System(
      'Test/CurrentReader',
      { events: { damage: thisTick(readEvent(Damage)) } },
      ({ events }) => {
        current = events.damage.all().length
      },
    )
    const PreviousReader = System(
      'Test/PreviousReader',
      { events: { damage: readEvent(Damage) } },
      ({ events }) => {
        previous = events.damage.all().length
      },
    )

    expect(runtime.tick(schedule(Writer, CurrentReader)).ok).toBe(true)
    expect(current).toBe(1)
    expect(previous).toBe(-1)

    expect(runtime.tick(schedule(PreviousReader)).ok).toBe(true)
    expect(previous).toBe(1)
    expect(current).toBe(1)

    const badOrder = runtime.tick(schedule(CurrentReader, Writer))
    expect(badOrder.ok).toBe(false)
    if (!badOrder.ok && badOrder.error.kind === 'requirement') {
      expect(badOrder.error.requirement).toContain('from this tick')
    }

    // 宿主能读到上一帧发布的事件；失败帧的顺延到下一个成功帧
    const Ping = event<{ value: number }>()('Test/HostPing')
    let emitted = 0
    const hostRuntime = Runtime.make()
    const Emit = System(
      'Test/HostEmit',
      { events: { ping: writeEvent(Ping) } },
      ({ events }) => events.ping.emit({ value: ++emitted }),
    )
    const Boom = System('Test/HostBoom', {}, () => {
      throw new Error('frame boom')
    })

    expect(hostRuntime.events(Ping)).toEqual([])

    expect(hostRuntime.tick(schedule(Emit)).ok).toBe(true)
    expect(hostRuntime.events(Ping)).toEqual([{ value: 1 }])

    // 这一帧 emit 了、随后整帧失败：宿主读到的还是上一帧的
    expect(hostRuntime.tick(schedule(Emit, Boom)).ok).toBe(false)
    expect(hostRuntime.events(Ping)).toEqual([{ value: 1 }])

    // 下一个成功的帧把攒下的事件一起发布
    expect(hostRuntime.tick(schedule()).ok).toBe(true)
    expect(hostRuntime.events(Ping)).toEqual([{ value: 2 }])

    // 没有新事件的帧发布空
    expect(hostRuntime.tick(schedule()).ok).toBe(true)
    expect(hostRuntime.events(Ping)).toEqual([])
  })
})

describe('Clock', () => {
  it('按固定步长累计，非正整数直接报错', () => {
    const clock = Clock.hz(60)
    expect(clock.advance(1 / 60)).toBe(1)
    expect(clock.advance(1 / 120)).toBe(0)
    expect(clock.advance(1 / 120)).toBe(1)
    clock.reset()
    expect(clock.advance(0.5)).toBe(30)
    expect(() => Clock.hz(59.94)).toThrow(/正整数/)
    expect(() => Clock.hz(0)).toThrow(/正整数/)
  })
})
