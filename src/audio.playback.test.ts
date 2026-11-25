// The Phaser-facing half of audio.ts, against a fake sound manager and fake timers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';

/** A stand-in sound that records every volume and rate write. */
function fakeSound(name: string) {
  const s = {
    name, isPlaying: false, pendingRemove: false,
    volumes: [] as number[], rates: [] as number[],
    _v: 1, _r: 1,
    get volume() { return this._v; },
    set volume(v: number) { this._v = v; this.volumes.push(v); },
    get rate() { return this._r; },
    set rate(r: number) { this._r = r; this.rates.push(r); },
    play() { this.isPlaying = true; },
    destroy() { this.isPlaying = false; this.pendingRemove = true; },
    once() {},
  };
  return s;
}
type Fake = ReturnType<typeof fakeSound>;

function fakeScene() {
  const made: Fake[] = [];
  const add = (key: string) => { const s = fakeSound(key); made.push(s); return s; };
  const scene = {
    cache: { audio: { exists: () => true } },
    sound: { add },
    game: { sound: { locked: false, add } },
    events: { once() {} },
  } as unknown as Phaser.Scene;
  return { scene, made };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('window', globalThis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('audio playback', () => {
  it('leaves the heartbeat alone while nothing changes', async () => {
    const { loop } = await import('./audio');
    const { scene, made } = fakeScene();
    const beat = loop(scene, 'heartbeat', 0)!;
    const s = made[0]!;
    const writes = () => s.volumes.length + s.rates.length;
    const before = writes();
    for (let i = 0; i < 60; i++) beat.set(0, 1); // a second at rest: no Shade nearby
    expect(writes()).toBe(before);
    for (let i = 0; i < 60; i++) beat.set(1, 1.5); // a second at full dread
    expect(s.rates).toEqual([1.5]);
    expect(s._v).toBeGreaterThan(0);
  });

  it('only rebuilds the beat when its speed moves a step', async () => {
    const { loop } = await import('./audio');
    const { scene, made } = fakeScene();
    const beat = loop(scene, 'heartbeat', 0)!;
    // the Shade drifts closer over two seconds
    for (let i = 0; i <= 120; i++) { const dread = i / 120; beat.set(dread, 1 + dread * 0.5); }
    const rates = made[0]!.rates;
    expect(rates.length).toBeLessThanOrEqual(26);
    expect(rates.at(-1)).toBe(1.5);
  });

  it('stops fading a track in once another one takes over', async () => {
    const { playMusic } = await import('./audio');
    const { scene, made } = fakeScene();
    playMusic(scene, 'lullaby');
    vi.advanceTimersByTime(300); // still fading in
    playMusic(scene, 'insistent');
    const old = made[0]!;
    const from = old.volumes.length;
    vi.advanceTimersByTime(1000);
    const after = old.volumes.slice(from);
    for (let i = 1; i < after.length; i++) expect(after[i]!, `write ${i}`).toBeLessThanOrEqual(after[i - 1]!);
    expect(old.pendingRemove).toBe(true);
  });
});
