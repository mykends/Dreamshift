import { describe, expect, it } from 'vitest';
import { RECIPES } from './procgen';
import { ENDING, INTERLUDES, NIGHT_CLOCK, interludeLine, phoneRoom, tear } from './story';
import type { Room } from './logic';

describe('story', () => {
  it('has a clock time for every dream, ending at seven', () => {
    expect(NIGHT_CLOCK).toHaveLength(RECIPES.length);
    expect(NIGHT_CLOCK.at(-1)).toBe('7:00');
  });

  it('has one interlude part per dream in each act', () => {
    expect(INTERLUDES).toHaveLength(3);
    for (const parts of INTERLUDES) expect(parts).toHaveLength(5);
  });

  it('gives every dream a shard line that fits the wake screen', () => {
    for (const r of RECIPES) {
      expect(r.memory.length).toBeGreaterThan(0);
      expect(r.memory.length).toBeLessThanOrEqual(80);
    }
    expect(ENDING.awake.at(-1)).toBe('It rings once. Someone picks up.');
  });

  it('tears long words and keeps short words and punctuation', () => {
    expect(tear('The phone is face down on the nightstand.')).toBe('The _____ is ____ ____ on the __________.');
    expect(tear('There is a draft that starts with "I\'m sorry."')).toBe('_____ is a _____ ____ ______ ____ "I\'m _____."');
  });

  it('shows only the interlude parts you have', () => {
    expect(interludeLine(0, [true, true, true, true, true])).toBe('You had someone who always called first.');
    expect(interludeLine(0, [true, false, false, true, false])).toBe('You had _______ who ______ called _____.');
  });

  it('puts the phone in an ordinary room, the same one every time', () => {
    const room = (id: number, extra: Partial<Room> = {}): Room => ({ id, doors: 0b0101, anchored: false, exit: false, fragment: false, ...extra });
    const rooms = [room(0), room(1, { exit: true }), room(2, { fragment: true }), room(3, { doors: 0 }), room(4, { shade: true }), room(5)];
    for (let seed = 1; seed <= 50; seed++) {
      const id = phoneRoom(rooms, 0, seed);
      expect(id).toBe(5);
      expect(phoneRoom(rooms, 0, seed)).toBe(id);
    }
    expect(phoneRoom([room(0)], 0, 1)).toBeUndefined();
  });
});
