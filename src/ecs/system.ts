/**
 * System：声明式访问规格 + 只拿到自己声明的上下文。
 *
 * 系统 body 的 resources / services 类型完全由 spec 推导：
 * 没声明的东西在类型上根本不存在；声明成读的单元格没有 set。
 */

import type {
  AnyResource,
  AnyService,
  ReadResourceAccess,
  ResourceValue,
  ServiceAccess,
  ServiceValue,
  WriteResourceAccess,
} from './descriptor'
import type { ReadCell, WriteCell } from './types'

// —— Spec ——

export interface SystemSpec {
  resources?: Record<string, ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>>
  services?: Record<string, ServiceAccess<AnyService>>
}

type ResourcesOf<S> = S extends { resources?: infer R }
  ? NonNullable<R> extends Record<
      string,
      ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>
    >
    ? NonNullable<R>
    : {}
  : {}

type ServicesOf<S> = S extends { services?: infer V }
  ? NonNullable<V> extends Record<string, ServiceAccess<AnyService>>
    ? NonNullable<V>
    : {}
  : {}

// —— 上下文 ——

export type ResourceContext<R> = {
  [K in keyof R]: R[K] extends WriteResourceAccess<infer D>
    ? WriteCell<ResourceValue<D>>
    : R[K] extends ReadResourceAccess<infer D>
      ? ReadCell<ResourceValue<D>>
      : never
}

export type ServiceContext<S> = {
  [K in keyof S]: S[K] extends ServiceAccess<infer D> ? ServiceValue<D> : never
}

export type SystemContext<Spec extends SystemSpec> = {
  resources: ResourceContext<ResourcesOf<Spec>>
  services: ServiceContext<ServicesOf<Spec>>
}

export interface SystemDef<Id extends string = string, Spec extends SystemSpec = SystemSpec> {
  readonly kind: 'system'
  readonly id: Id
  readonly spec: Spec
  readonly run: (context: SystemContext<Spec>) => void
}

export type AnySystem = SystemDef<string, SystemSpec>

export function System<const Id extends string, const Spec extends SystemSpec>(
  id: Id,
  spec: Spec,
  run: (context: SystemContext<Spec>) => void,
): SystemDef<Id, Spec> {
  return { kind: 'system', id, spec, run }
}
