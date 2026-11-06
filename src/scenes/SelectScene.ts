import Phaser from 'phaser';
import { LEVELS, hasFragment } from '../levels';
import { GAME_W, TEXT } from '../view/constants';
import { loadProgress, unlockAll } from '../view/progress';
import { label, textButton } from '../view/ui';

export class SelectScene extends Phaser.Scene {
  constructor() {
    super('select');
  }

  create(): void {
    this.add.image(0, 0, 'bg_night').setOrigin(0);
    const progress = loadProgress();

    label(this, GAME_W / 2, 40, 'ACT I', { size: 16, origin: [0.5, 0.5], color: TEXT.hi });
    label(this, GAME_W / 2, 58, 'the soft hours', { origin: [0.5, 0.5], color: TEXT.frag });

    const card = 52;
    const gap = 12;
    const total = LEVELS.length * card + (LEVELS.length - 1) * gap;
    const x0 = (GAME_W - total) / 2;
    const y0 = 100;

    LEVELS.forEach((level, i) => {
      const done = progress.completed.includes(level.name);
      const unlocked = unlockAll() || i === 0 || progress.completed.includes(LEVELS[i - 1]!.name);
      const frag = progress.fragments.includes(level.name);
      const x = x0 + i * (card + gap);

      const g = this.add.graphics();
      const draw = (hover: boolean) => {
        g.clear();
        g.fillStyle(0x221d42, unlocked ? 1 : 0.5).fillRect(x, y0, card, card);
        g.lineStyle(1, hover ? 0xffffff : done ? 0xffe9a8 : unlocked ? 0x8d7aa6 : 0x3a3468).strokeRect(x + 0.5, y0 + 0.5, card - 1, card - 1);
      };
      draw(false);

      label(this, x + card / 2, y0 + 18, String(i + 1), {
        size: 16,
        origin: [0.5, 0.5],
        color: unlocked ? (done ? TEXT.sun : TEXT.ui) : TEXT.dim,
      });
      if (unlocked) {
        if (hasFragment(level)) {
          this.add.image(x + card / 2, y0 + 38, frag ? 'icon_fragment_full' : 'icon_fragment_empty').setAlpha(frag ? 1 : 0.5);
        }
        const zone = this.add.zone(x, y0, card, card).setOrigin(0).setInteractive({ useHandCursor: true });
        zone.on('pointerover', () => draw(true)).on('pointerout', () => draw(false));
        zone.on('pointerdown', () => this.scene.start('game', { index: i }));
      } else {
        this.add.image(x + card / 2, y0 + 38, 'icon_lock').setAlpha(0.6);
      }
      label(this, x + card / 2, y0 + card + 8, level.name.toLowerCase(), {
        origin: [0.5, 0],
        color: unlocked ? TEXT.ui : TEXT.dim,
        align: 'center',
        wrap: card + gap,
      });
    });

    const withFragments = LEVELS.filter(hasFragment);
    const frags = progress.fragments.filter((f) => withFragments.some((l) => l.name === f)).length;
    label(this, GAME_W / 2, 214, `memories  ${frags} / ${withFragments.length}`, { origin: [0.5, 0.5], color: TEXT.frag });
    textButton(this, GAME_W / 2, 244, 'back', () => this.scene.start('title'));
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('title'));
    this.add.image(0, 0, 'vignette').setOrigin(0);
    this.cameras.main.fadeIn(300, 20, 17, 40);
  }
}
