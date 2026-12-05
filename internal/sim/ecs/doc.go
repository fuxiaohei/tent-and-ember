// Package ecs 是 tiny-town ECS 的 1:1 Go 移植（TS src/ecs/*，读取自 TS@987a513）。
//
// 语义基准是 TS Runtime：实体句柄（generation×2^20+index）、组件/标签/资源/事件/服务、
// 延迟命令缓冲（reserve 即返句柄、flush 先全量校验再落库）、有序调度（applyDeferred）、
// 事件三态（上 tick / 本 tick / 失败帧顺延）、requirement 预检、可选 rollbackFrame
// 帧级回滚。行为必须与 TS 逐条一致（AGENTS.md 硬规则 1）。
//
// # API 形态的 Go 化（行为不变）
//
//   - 类型层安全降级为运行时守卫：TS 用 phantom brand + spec 推导让未声明的访问
//     在编译期不存在；Go 这里用泛型描述符（Component[T] 等）+ 运行时类型检查 +
//     命令权限检查（TS CommandHandleImpl 的兜底检查，1:1），错误信息同 TS 文案。
//   - Result<T,E> → (值, error)；预期内失败与异常（panic）走同一条回滚路径
//     （Tick 内 recover，等价 TS 的 try/catch）。
//   - Generator → iter.Seq；DeepReadonly 只读约定 → ReadCell 只有 Get。
//   - Clock.hz 非法 → 返回 error（TS throw）。
package ecs
