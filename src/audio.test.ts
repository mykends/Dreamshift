import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, DREAM_TRACKS, MUSIC, SFX, actOf, ambienceFor, audioUrls, clampLevel, detuneFor, musicFile, parseSettings, slideFor, trackFor,
} from './audio';
import { RECIPES } from './procgen';

describe('audio', () => {
  it('has every file the game asks for, in both formats', () => {
    const files = [...SFX, ...MUSIC.map(musicFile)];
    for (const f of files) for (const url of audioUrls(f)) expect(existsSync(`public/${url}`), url).toBe(true);
  });

  it('picks one known track for every dream', () => {
    expect(DREAM_TRACKS).toHaveLength(RECIPES.length);
    RECIPES.forEach((_, i) => expect(MUSIC).toContain(trackFor(i)));
  });

  it('gets heavier act by act', () => {
    expect([0, 5, 10].map(actOf)).toEqual([0, 1, 2]);
    expect([0, 5, 10].map(slideFor)).toEqual(['slide_drawer', 'slide_chest', 'slide_stone']);
    expect(detuneFor(0)).toBeGreaterThan(detuneFor(5));
    expect(detuneFor(5)).toBeGreaterThan(detuneFor(14));
  });

  it('keeps levels in tens between 0 and 100%', () => {
    expect(clampLevel(0.7 + 0.1)).toBe(0.8);
    expect(clampLevel(1.3)).toBe(1);
    expect(clampLevel(-0.2)).toBe(0);
    expect(clampLevel(Number.NaN)).toBe(0);
  });

  it('reads saved settings, and falls back on anything broken', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"music":0.3}')).toEqual({ music: 0.3, sfx: DEFAULT_SETTINGS.sfx });
    expect(parseSettings('{"music":"loud","sfx":5}')).toEqual({ music: DEFAULT_SETTINGS.music, sfx: 1 });
  });

  it('rains in the storm and keeps the crickets outside whimsical nights', () => {
    RECIPES.forEach((r, i) => {
      const bed = ambienceFor(i, r);
      if (r.lightning) expect(bed).toBe('amb_rain');
      else if (bed) expect(actOf(i) === 0 && !r.dark).toBe(true);
    });
  });
});
