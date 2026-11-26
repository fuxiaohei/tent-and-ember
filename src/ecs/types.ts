/**
 * ECS 基础类型：实体句柄、只读视图、组件单元格。
 *
 * 这里刻意不依赖任何运行时对象，方便其它模块只引类型。
 */

declare const entityBrand: unique symbol

/**
 * 实体句柄。只由 World / 查询结果产出，不能凭空手写数字。
 * 低 20 位是索引，高位是 generation；索引复用后旧句柄自动失效。
 */
export type Entity = number & { readonly [entityBrand]: true }

/**
 * 深层只读：系统通过 get() 拿到的值不能在类型层面被就地修改。
 *
 * 原始类型分支必须排在 object 之前：`Entity` 是 `number & { brand }`，
 * 它 `extends object`，摊平会把 brand 和数值语义一起丢掉（取回来得处处 as Entity）。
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

/** 只读组件单元格。 */
export interface ReadCell<T> {
  get(): DeepReadonly<T>
}

/** 可写组件单元格：写入走方法，读取仍是只读视图。 */
export interface WriteCell<T> extends ReadCell<T> {
  set(value: T): void
  update(update: (current: DeepReadonly<T>) => T): void
}
