/**
 * ECS 基础类型：只读视图与资源单元格。
 *
 * 这里刻意不依赖任何运行时对象，方便其它模块只引类型。
 */

/**
 * 深层只读：系统通过 get() 拿到的值不能在类型层面被就地修改。
 */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends number | string | boolean | bigint | symbol | null | undefined
    ? T
    : T extends readonly (infer U)[]
      ? readonly DeepReadonly<U>[]
      : T extends object
        ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
        : T

/** 只读资源单元格。 */
export interface ReadCell<T> {
  get(): DeepReadonly<T>
}

/** 可写资源单元格：写入走方法，读取仍是只读视图。 */
export interface WriteCell<T> extends ReadCell<T> {
  set(value: T): void
  update(update: (current: DeepReadonly<T>) => T): void
}
