/**
 * ECS 描述符与访问声明：资源 / 服务 + 读写声明。
 *
 * 数据先声明，系统再用 read / write 明确声明自己只能用哪些东西。
 * 类型参数里的字符串名字让两个结构相同但语义不同的资源也不会互相赋值。
 */

declare const resourcePhantom: unique symbol
declare const servicePhantom: unique symbol

export interface Resource<T, N extends string = string> {
  readonly kind: 'resource'
  readonly id: N
  readonly [resourcePhantom]?: T
}

export interface Service<T, N extends string = string> {
  readonly kind: 'service'
  readonly id: N
  readonly [servicePhantom]?: T
}

export type AnyResource = Resource<unknown, string>
export type AnyService = Service<unknown, string>

/** 资源的数据类型 */
export type ResourceValue<R extends AnyResource> = R extends Resource<infer T, string> ? T : never
export type ServiceValue<S extends AnyService> = S extends Service<infer T, string> ? T : never

// 描述符工厂。名字用 const 泛型推断成字面量，写错名字会得到清晰错误。

export const Resource =
  <T>() =>
  <const N extends string>(id: N): Resource<T, N> => ({ kind: 'resource', id })

export const Service =
  <T>() =>
  <const N extends string>(id: N): Service<T, N> => ({ kind: 'service', id })

// —— 访问声明（readResource / writeResource / service） ——

export interface ReadResourceAccess<R extends AnyResource> {
  readonly kind: 'resource-read'
  readonly resource: R
}

export interface WriteResourceAccess<R extends AnyResource> {
  readonly kind: 'resource-write'
  readonly resource: R
}

export type ResourceAccess = ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>

export const readResource = <R extends AnyResource>(resource: R): ReadResourceAccess<R> => ({
  kind: 'resource-read',
  resource,
})

export const writeResource = <R extends AnyResource>(resource: R): WriteResourceAccess<R> => ({
  kind: 'resource-write',
  resource,
})

export interface ServiceAccess<S extends AnyService> {
  readonly kind: 'service'
  readonly service: S
}

export const service = <S extends AnyService>(svc: S): ServiceAccess<S> => ({
  kind: 'service',
  service: svc,
})
