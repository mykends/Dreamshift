import Phaser from 'phaser';
import { houseTextures } from '../dream/house';
import { ASSETS, FONT, SHEETS } from '../view/constants';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    for (const key of ASSETS) this.load.image(key, `assets/${key}.png`);
    for (const key of houseTextures()) if (!(ASSETS as readonly string[]).includes(key)) this.load.image(key, `assets/${key}.png`);
    for (const paper of ['plank', 'stone']) for (const v of ['side', 'top']) this.load.image(`bg_${v}_${paper}`, `assets/bg_${v}_${paper}.png`);
    for (const [key, cfg] of Object.entries(SHEETS)) this.load.spritesheet(key, `assets/${key}.png`, cfg);
  }

  async create(): Promise<void> {
    this.anims.create({ key: 'sleeper-idle', frames: this.anims.generateFrameNumbers('sleeper', { frames: [0, 1] }), frameRate: 2, repeat: -1 });
    this.anims.create({ key: 'sleeper-walk', frames: this.anims.generateFrameNumbers('sleeper', { frames: [2, 3, 4, 5] }), frameRate: 12, repeat: -1 });
    this.anims.create({ key: 'sleeper-climb', frames: this.anims.generateFrameNumbers('sleeper', { frames: [6, 7] }), frameRate: 8, repeat: -1 });
    this.anims.create({ key: 'top-down', frames: this.anims.generateFrameNumbers('sleeper_top', { frames: [0, 1] }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: 'top-up', frames: this.anims.generateFrameNumbers('sleeper_top', { frames: [2, 3] }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: 'top-side', frames: this.anims.generateFrameNumbers('sleeper_top', { frames: [4, 5] }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: 'shade-drift', frames: this.anims.generateFrameNumbers('shade', { start: 0, end: 2 }), frameRate: 5, repeat: -1 });
    this.anims.create({ key: 'fragment-shine', frames: this.anims.generateFrameNumbers('fragment', { start: 0, end: 3 }), frameRate: 6, repeat: -1 });

    // Text objects render once, so the pixel font must be ready before any scene draws text.
    try {
      await document.fonts.load(`8px ${FONT}`);
    } catch {
      /* fall back to the browser font */
    }
    this.scene.start('title');
  }
}
