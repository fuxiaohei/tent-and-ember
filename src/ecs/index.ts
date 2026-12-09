/**
 * ECS 核心库：资源 / 服务 + 显式访问声明 + 有序调度。
 *
 * - 描述符：Resource / Service
 * - 系统：System(id, spec, run)，spec 决定 body 能看见什么
 * - 调度：schedule(A, B, C)
 * - 运行时：Runtime.make({ resources, services }).tick(schedule)
 */

export * from './result'
export * from './descriptor'
export * from './system'
export * from './runtime'
