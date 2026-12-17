import { Injectable } from '@nestjs/common';
import type { LiveChangesPort } from '../../application/live/live-changes.port.js';
import { LiveLimitReachedError } from '../../domain/errors/live.errors.js';

export const MAX_PER_TOPIC = 10;
export const MAX_PER_OWNER = 20;
export const MAX_TOTAL = 500;

type Watcher = () => void;

function addTo<K>(counts: Map<K, number>, key: K): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function removeFrom<K>(counts: Map<K, number>, key: K): void {
  const left = (counts.get(key) ?? 1) - 1;
  if (left <= 0) counts.delete(key);
  else counts.set(key, left);
}

// Avisos en la memoria de este proceso. Supone una sola copia de la API (design D3).
@Injectable()
export class LocalLiveChanges implements LiveChangesPort {
  private readonly byTopic = new Map<string, Set<Watcher>>();
  private readonly byOwner = new Map<string, number>();
  private total = 0;

  notify(topic: string): void {
    for (const watcher of [...(this.byTopic.get(topic) ?? [])]) {
      try {
        watcher();
      } catch {
        // Una página con problemas no puede frenar a las demás ni al guardado.
      }
    }
  }

  watch(topic: string, owner: string | null, onChange: () => void): () => void {
    this.assertRoom(topic, owner);
    const watcher: Watcher = () => onChange();
    const watchers = this.byTopic.get(topic) ?? new Set<Watcher>();
    watchers.add(watcher);
    this.byTopic.set(topic, watchers);
    if (owner !== null) addTo(this.byOwner, owner);
    this.total += 1;
    return () => this.release(topic, owner, watcher);
  }

  private assertRoom(topic: string, owner: string | null): void {
    const full =
      (this.byTopic.get(topic)?.size ?? 0) >= MAX_PER_TOPIC ||
      (owner !== null && (this.byOwner.get(owner) ?? 0) >= MAX_PER_OWNER) ||
      this.total >= MAX_TOTAL;
    if (full) throw new LiveLimitReachedError();
  }

  // Soltar dos veces libera un solo lugar: la segunda no encuentra el watcher.
  private release(topic: string, owner: string | null, watcher: Watcher): void {
    const watchers = this.byTopic.get(topic);
    if (!watchers?.delete(watcher)) return;
    if (watchers.size === 0) this.byTopic.delete(topic);
    if (owner !== null) removeFrom(this.byOwner, owner);
    this.total -= 1;
  }
}
