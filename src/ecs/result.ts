/** 显式失败：预期内的错误用返回值表达，不抛异常。 */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value })
export const failure = <E>(error: E): Result<never, E> => ({ ok: false, error })

export const Result = { ok, failure }

export function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok
}

export function isFailure<T, E>(result: Result<T, E>): result is { ok: false; error: E } {
  return !result.ok
}
