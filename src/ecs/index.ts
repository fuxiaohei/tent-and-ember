/**
 * ECS 核心库：声明式描述符 + 显式访问声明。
 *
 * - 描述符：Component / Tag / Resource / event / Service
 * - 系统：System(id, spec, run)，spec 决定 body 能看见什么；读模型需显式声明 world: true
 * - 查询：query({ selection: { position: read(Position) }, with: [Player] })
 * - 命令：commandPermissions(spawns(...), despawns(...), inserts(...), tags(...)) + commands.spawn(...) / addTag(...)
 * - 调度：schedule(A, B, applyDeferred(), C)
 * - 运行时：Runtime.make({ resources, services }).tick(schedule)
 */

export * from './types'
export * from './result'
export * from './descriptor'
export * from './world'
export * from './commands'
export * from './system'
export * from './runtime'
export * from './clock'
