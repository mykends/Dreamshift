// Player settings, stored in this browser only. Every access is guarded, like progress.
const KEY = 'dreamshift.settings.v1';

/**
 * classic: WASD / arrows move, Shift + the same keys shifts.
 * split:   IJKL / arrows move, Shift + WASD shifts (one hand moves, the other shifts).
 */
export type ControlLayout = 'classic' | 'split';

interface Settings {
  controls: ControlLayout;
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return { controls: s.controls === 'split' ? 'split' : 'classic' };
    }
  } catch {
    /* storage unavailable: defaults */
  }
  return { controls: 'classic' };
}

// Kept in memory too, so the choice holds for the session even when storage is blocked.
let current: Settings | undefined;

export function controlLayout(): ControlLayout {
  current ??= load();
  return current.controls;
}

export function setControlLayout(layout: ControlLayout): void {
  current = { ...(current ?? load()), controls: layout };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* ignore */
  }
}
