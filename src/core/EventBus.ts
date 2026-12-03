import type { GameEventMap, IEventBus } from '@/types/game';

type Handler<T> = (payload: T) => void;

/**
 * Strongly-typed pub/sub event bus connecting Combat, Bosses, Audio, VFX, and UI.
 */
export class EventBus implements IEventBus {
  private readonly listeners = new Map<keyof GameEventMap, Set<Handler<unknown>>>();

  on<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    bucket.add(handler as Handler<unknown>);
    return () => this.off(event, handler);
  }

  once<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): () => void {
    const wrapped = (payload: GameEventMap[K]): void => {
      this.off(event, wrapped);
      handler(payload);
    };
    return this.on(event, wrapped);
  }

  off<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): void {
    const bucket = this.listeners.get(event);
    if (!bucket) return;
    bucket.delete(handler as Handler<unknown>);
    if (bucket.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) return;
    // Snapshot so unsubscribe inside handlers never skips listeners
    const snapshot = Array.from(bucket);
    for (const handler of snapshot) {
      handler(payload);
    }
  }

  listenerCount<K extends keyof GameEventMap>(event?: K): number {
    if (event !== undefined) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.size;
    }
    return total;
  }

  clear(): void {
    this.listeners.clear();
  }
}
