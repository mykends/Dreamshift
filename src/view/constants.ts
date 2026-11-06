// Shared view constants. Pixel-art game: everything is laid out in game pixels.
export const GAME_W = 480;
export const GAME_H = 270;
export const CELL = 36;

/** Where the walker's feet sit inside a room, and the room's horizontal centre. */
export const FEET_Y = 32;
export const ROOM_MID_X = 18;

export const FONT = 'Silkscreen';
export const TEXT = {
  ui: '#d9d2ff',
  hi: '#ffffff',
  dim: '#6b6396',
  frag: '#ff9ad5',
  sun: '#ffe9a8',
} as const;

/** Animation timings in ms. Tune feel here. */
export const T = {
  slide: 170,
  walk: 340,
  climb: 380,
  bump: 90,
  rewind: 140,
} as const;

export const WALLPAPERS = ['lavender', 'mint', 'peach', 'sky', 'rose'] as const;
export const FLOOR_PROPS = ['bed', 'dresser', 'chair', 'teddy', 'plant', 'clock'] as const;
export const WALL_PROPS = ['window', 'picture', 'frame_round'] as const;

export const ASSETS = [
  ...WALLPAPERS.map((w) => `wallpaper_${w}`),
  'wallpaper_sunrise',
  'wall_w_open', 'wall_w_closed', 'wall_e_open', 'wall_e_closed',
  'ceiling_open', 'ceiling_closed', 'floor_open', 'floor_closed',
  'ladder_up', 'ladder_down',
  'void_0', 'void_1', 'void_2',
  ...FLOOR_PROPS.map((p) => `prop_${p}`),
  ...WALL_PROPS.map((p) => `prop_${p}`),
  'prop_shelf', 'prop_lamp', 'light_cone',
  'exit_door', 'exit_glow', 'anchor_overlay',
  'arrow', 'z', 'bg_night', 'vignette',
  'icon_lock', 'icon_undo', 'icon_restart', 'icon_wait', 'icon_menu',
  'icon_fragment_empty', 'icon_fragment_full',
  // free-roam mode
  ...WALLPAPERS.map((w) => `bg_side_${w}`), 'bg_side_sunrise',
  ...WALLPAPERS.map((w) => `bg_top_${w}`), 'bg_top_sunrise',
  'exit_mat', 'shade_eyes', 'light_mask',
] as const;

export const SHEETS = {
  sleeper: { frameWidth: 12, frameHeight: 16 },
  fragment: { frameWidth: 7, frameHeight: 7 },
  sleeper_top: { frameWidth: 10, frameHeight: 10 },
  tiles_side: { frameWidth: 8, frameHeight: 8 },
  tiles_top: { frameWidth: 8, frameHeight: 8 },
  shade: { frameWidth: 12, frameHeight: 12 },
} as const;
