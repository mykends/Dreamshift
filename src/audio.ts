// Music and sound. Every file is human-made (CC0, credited in CREDITS.md) and lives in
// public/assets/audio as .ogg with an .mp3 fallback. Sound effects load at boot; music
// loads the first time it's needed, so the game starts without a 15 MB download.
//
// The tables and pickers at the top are pure (tested in audio.test.ts); the functions
// below them drive Phaser's game-wide sound manager, so music carries across scenes.
import type Phaser from 'phaser';

export const SFX = [
  'step', 'step_carpet_0', 'step_carpet_1', 'step_carpet_2', 'step_carpet_3', 'step_carpet_4', 'land',
  'slide_drawer', 'slide_chest', 'slide_stone', 'thud', 'bump', 'undo',
  'heartbeat', 'shard', 'keys', 'unlock', 'chime', 'door_creak', 'whoosh', 'phone', 'thunder', 'match', 'clock', 'windup',
  'click', 'confirm', 'back', 'toggle',
  'amb_rain', 'amb_crickets',
] as const;
export type SfxKey = (typeof SFX)[number];

export const MUSIC = [
  'happy_lullaby', 'lullaby', 'endless_moons', 'strange_reality_warp', 'spooky_waltz', 'insistent', 'sad_tune',
] as const;
export type MusicKey = (typeof MUSIC)[number];

/** Where each file lives, best format first (Phaser plays the first one the browser supports). */
export const audioUrls = (file: string): string[] => [`assets/audio/${file}.ogg`, `assets/audio/${file}.mp3`];
export const musicFile = (key: MusicKey): string => `music_${key}`;

/**
 * One track per dream, in order. Act 1 is lullabies, except dream 4 (the first glimpse
 * of the Shade), which gets a taste of the music box gone wrong. Act 2 is the surreal
 * pack, act 3 the nightmare. The wake screen after dream 15 plays `sad_tune`.
 */
export const DREAM_TRACKS: readonly MusicKey[] = [
  'happy_lullaby', 'lullaby', 'happy_lullaby', 'spooky_waltz', 'lullaby',
  'endless_moons', 'strange_reality_warp', 'endless_moons', 'strange_reality_warp', 'endless_moons',
  'spooky_waltz', 'insistent', 'insistent', 'spooky_waltz', 'insistent',
];
export const MENU_TRACK: MusicKey = 'lullaby';
export const ENDING_TRACK: MusicKey = 'sad_tune';

export const actOf = (index: number): 0 | 1 | 2 => Math.min(2, Math.max(0, Math.floor(index / 5))) as 0 | 1 | 2;
export const trackFor = (index: number): MusicKey => DREAM_TRACKS[index] ?? DREAM_TRACKS[DREAM_TRACKS.length - 1]!;

/** The house gets heavier as the night goes on: a drawer, then a chest, then stone. */
export const slideFor = (index: number): SfxKey => (['slide_drawer', 'slide_chest', 'slide_stone'] as const)[actOf(index)];

/** Sound effects sink lower act by act (cents), as DESIGN.md "Look and sound" plans. */
export const detuneFor = (index: number): number => [0, -150, -300][actOf(index)]!;

/** The bed under a dream: rain in a storm, crickets outside on whimsical nights, else quiet. */
export function ambienceFor(index: number, recipe: { lightning?: boolean; dark?: boolean }): SfxKey | null {
  if (recipe.lightning) return 'amb_rain';
  if (actOf(index) === 0 && !recipe.dark) return 'amb_crickets';
  return null;
}

// ---------------------------------------------------------------- the mix
//
// Every file is already levelled (tools/encode-audio.sh): one-shots sound equally loud,
// footsteps sit a little lower, beds and music are levelled by long-term loudness.
// So the code plays everything at the same volume; this table holds the few deliberate
// differences, all in one place.

/** Per-sound trim on top of the levelled file. Anything not listed plays at 1. */
export const MIX: Partial<Record<SfxKey, number>> = {
  // Menus and buttons sit under the game.
  click: 0.6, confirm: 0.6, back: 0.6, toggle: 0.6,
};
/** Music sits under the sound effects, so the house always cuts through. */
const MUSIC_BASE = 0.425; // 0.5, then 15% down after playtesting (Nov 22)
const SFX_BASE = 0.68; // 0.8, then 15% down after playtesting (Nov 22)

// Phaser's web-audio and HTML5 sounds both have volume and rate; the base type doesn't say so.
type Vol = Phaser.Sound.BaseSound & { volume: number; rate: number };
const setVol = (s: Phaser.Sound.BaseSound, v: number): void => {
  (s as Vol).volume = v;
};

// ---------------------------------------------------------------- settings, remembered per browser

export interface AudioSettings {
  /** 0..1, set in the menu. */
  music: number;
  sfx: number;
}
const SETTINGS_KEY = 'dreamshift.audio.v1';
const MUTE_KEY = 'dreamshift.audio.muted';
export const DEFAULT_SETTINGS: AudioSettings = { music: 0.8, sfx: 0.8 };

/** Snap to tenths in 0..1 (so 0.30000000004 shows as 30%). */
export const clampLevel = (v: number): number => (Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 10) / 10 : 0);

/** Read saved settings; anything missing or broken falls back to the default. */
export function parseSettings(raw: string | null): AudioSettings {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<AudioSettings>) : {};
    return {
      music: typeof p.music === 'number' ? clampLevel(p.music) : DEFAULT_SETTINGS.music,
      sfx: typeof p.sfx === 'number' ? clampLevel(p.sfx) : DEFAULT_SETTINGS.sfx,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: settings still work for this visit
  }
}
function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

let settings: AudioSettings = parseSettings(readStorage(SETTINGS_KEY));
export const audioSettings = (): AudioSettings => ({ ...settings });

/** Change a level from the menu. Takes effect at once, on everything already playing. */
export function setLevel(which: keyof AudioSettings, value: number): void {
  settings = { ...settings, [which]: clampLevel(value) };
  writeStorage(SETTINGS_KEY, JSON.stringify(settings));
  if (which === 'sfx') for (const l of loops) applyLoop(l);
  else if (current && !current.fading) setVol(current.sound, musicVolume());
}

const sfxVolume = (key: SfxKey, situational = 1): number => SFX_BASE * settings.sfx * (MIX[key] ?? 1) * situational;
const musicVolume = (): number => MUSIC_BASE * settings.music;

/** Apply the saved mute setting, and let M toggle sound from any screen. */
export function installAudio(game: Phaser.Game): void {
  game.sound.mute = readStorage(MUTE_KEY) === '1';
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.repeat) return;
    game.sound.mute = !game.sound.mute;
    writeStorage(MUTE_KEY, game.sound.mute ? '1' : '0');
    if (!game.sound.mute && game.cache.audio.exists('toggle')) game.sound.play('toggle', { volume: sfxVolume('toggle') });
  });
}

// ---------------------------------------------------------------- sound effects

export interface SfxOptions {
  /** Situational, on top of the mix: 0.5 is "this one, here, is quieter" (a ladder rung, a wardrobe door). */
  volume?: number;
  rate?: number;
  detune?: number;
  /** Cut it off (with a short fade) after this long. Runs on the clock, not the scene, so it survives a restart. */
  maxMs?: number;
}

/** Fire and forget. Silently does nothing if the file didn't load. */
export function sfx(scene: Phaser.Scene, key: SfxKey, o: SfxOptions = {}): Phaser.Sound.BaseSound | null {
  if (!scene.cache.audio.exists(key)) return null;
  const s = scene.sound.add(key, { volume: sfxVolume(key, o.volume), rate: o.rate ?? 1, detune: o.detune ?? 0 });
  s.once('complete', () => s.destroy());
  s.play();
  if (o.maxMs !== undefined) window.setTimeout(() => fadeOut(s, 150), o.maxMs);
  return s;
}

/** A looping sound that belongs to one scene and stops when that scene ends. */
export interface Loop {
  /** Situational level, 0..1 (the heartbeat follows how close the Shade is). */
  set(level: number, rate?: number): void;
  stop(): void;
}
interface LoopState {
  key: SfxKey;
  sound: Phaser.Sound.BaseSound;
  level: number;
  rate: number;
}
const loops = new Set<LoopState>();
const applyLoop = (l: LoopState): void => setVol(l.sound, sfxVolume(l.key, l.level));

export function loop(scene: Phaser.Scene, key: SfxKey, level = 1): Loop | null {
  if (!scene.cache.audio.exists(key)) return null;
  const st: LoopState = { key, sound: scene.sound.add(key, { loop: true }), level, rate: 1 };
  applyLoop(st);
  st.sound.play();
  loops.add(st);
  const stop = () => {
    if (!loops.delete(st)) return;
    fadeOut(st.sound, 250);
  };
  scene.events.once('shutdown', stop);
  return {
    // Called every frame, so only touch Phaser when something moved: setting the rate on a
    // playing loop makes Phaser rebuild it. Rate goes in steps of 0.02, too small to hear.
    set(level, rate) {
      if (level !== st.level) {
        st.level = level;
        applyLoop(st);
      }
      if (rate === undefined) return;
      const r = Math.round(rate * 50) / 50;
      if (r === st.rate) return;
      st.rate = r;
      (st.sound as Vol).rate = r;
    },
    stop,
  };
}


/** Fade on a plain timer: tweens die with their scene, and scenes restart under us all the time. */
function fadeOut(s: Phaser.Sound.BaseSound, ms: number): void {
  const v = s as Vol;
  if (!s.isPlaying || ms <= 0) {
    s.destroy();
    return;
  }
  const from = v.volume;
  const t0 = performance.now();
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    if (s.isPlaying) v.volume = from * (1 - k);
    if (k >= 1) {
      window.clearInterval(id);
      s.destroy();
    }
  }, 30);
}

// ---------------------------------------------------------------- music

let current: { key: MusicKey; sound: Phaser.Sound.BaseSound; fading: boolean } | null = null;
let wanted: MusicKey | null = null;

/** Fade in toward the *current* music level, so moving the slider mid-fade still lands right. */
function fadeIn(c: NonNullable<typeof current>, ms: number): void {
  const v = c.sound as Vol;
  v.volume = 0;
  const t0 = performance.now();
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    // Stop once another track takes over, or this one would fight its own fade-out.
    if (current !== c || c.sound.pendingRemove) return window.clearInterval(id);
    v.volume = musicVolume() * k;
    if (k >= 1) {
      c.fading = false;
      window.clearInterval(id);
    }
  }, 30);
}

/** Menus: keep whatever is playing (the dream you just left); start `key` only into silence. */
export function keepMusic(scene: Phaser.Scene, key: MusicKey): void {
  if (current?.sound.isPlaying) return;
  playMusic(scene, key);
}

/** Crossfade to a track. Same track already playing: keep it going, so a restart doesn't jump. */
export function playMusic(scene: Phaser.Scene, key: MusicKey): void {
  wanted = key;
  if (current?.key === key && current.sound.isPlaying) return;
  const file = musicFile(key);
  const start = () => {
    if (wanted !== key || (current?.key === key && current.sound.isPlaying)) return;
    const mgr = scene.game.sound;
    const go = () => {
      if (wanted !== key) return;
      if (current) fadeOut(current.sound, 700);
      const s = mgr.add(file, { loop: true, volume: 0 });
      s.play();
      current = { key, sound: s, fading: true };
      fadeIn(current, 900);
    };
    // Browsers keep audio locked until the first click or key press.
    if (mgr.locked) mgr.once('unlocked', go);
    else go();
  };
  if (scene.cache.audio.exists(file)) {
    start();
    return;
  }
  scene.load.audio(file, audioUrls(file));
  scene.load.once(`filecomplete-audio-${file}`, start);
  if (!scene.load.isLoading()) scene.load.start();
}
