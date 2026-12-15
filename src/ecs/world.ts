/**
 * Lightweight, zero-dependency Entity-Component-System (ECS) kernel.
 *
 * Entities are plain numeric IDs. Components are pure data stored in typed
 * `ComponentStore` maps, and Systems are functions that query `EcsWorld`
 * for entities matching a set of component stores.
 */

export type Entity = number

/**
 * Typed storage for a single component kind, indexed by Entity ID.
 * Keeps component data decoupled from entity identity and system logic.
 */
export class ComponentStore<T> {
  readonly name: string
  private readonly data = new Map<Entity, T>()

  constructor(name: string) {
    this.name = name
  }

  /** Attach or replace component data on an entity. */
  set(entity: Entity, value: T): T {
    this.data.set(entity, value)
    return value
  }

  /** Retrieve component data for an entity, or undefined if absent. */
  get(entity: Entity): T | undefined {
    return this.data.get(entity)
  }

  /** Retrieve component data, throwing if the entity lacks this component. */
  require(entity: Entity): T {
    const value = this.data.get(entity)
    if (value === undefined) {
      throw new Error(`Entity ${entity} is missing required component "${this.name}"`)
    }
    return value
  }

  has(entity: Entity): boolean {
    return this.data.has(entity)
  }

  delete(entity: Entity): boolean {
    return this.data.delete(entity)
  }

  entries(): IterableIterator<[Entity, T]> {
    return this.data.entries()
  }

  values(): IterableIterator<T> {
    return this.data.values()
  }
}

/**
 * Central registry of entities and their component stores.
 * Headless and DOM-free so the simulation runs identically in Node tests and the browser.
 */
export class EcsWorld {
  private nextId: Entity = 1
  private readonly stores = new Set<ComponentStore<unknown>>()

  /** Allocate a fresh entity ID. */
  createEntity(): Entity {
    return this.nextId++
  }

  /** Remove an entity and all of its attached components from every registered store. */
  destroyEntity(entity: Entity): void {
    for (const store of this.stores) {
      store.delete(entity)
    }
  }

  /** Create and register a component store owned by this world. */
  createStore<T>(name: string): ComponentStore<T> {
    const store = new ComponentStore<T>(name)
    this.stores.add(store as ComponentStore<unknown>)
    return store
  }

  /** Iterate over every entity that has both `a` and `b` components. */
  *query2<A, B>(a: ComponentStore<A>, b: ComponentStore<B>): IterableIterator<[Entity, A, B]> {
    for (const [entity, compA] of a.entries()) {
      const compB = b.get(entity)
      if (compB !== undefined) yield [entity, compA, compB]
    }
  }
}
