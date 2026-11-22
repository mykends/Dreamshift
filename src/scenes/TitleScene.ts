import Phaser from 'phaser';
import { sfx } from '../audio';
import { GAME_H, GAME_W, TEXT } from '../view/constants';
import { label } from '../view/ui';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    this.add.image(0, 0, 'bg_night').setOrigin(0);

    label(this, GAME_W / 2, 64, 'DREAM SHIFT', { size: 24, origin: [0.5, 0.5], color: TEXT.hi });
    label(this, GAME_W / 2, 86, 'you are the dream', { origin: [0.5, 0.5], color: TEXT.frag });

    // A sleepwalker drifting back and forth across the hills.
    const sleeper = this.add.sprite(140, 236, 'sleeper').setOrigin(0.5, 1).play('sleeper-walk');
    this.tweens.add({
      targets: sleeper,
      x: 340,
      duration: 7000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      onYoyo: () => sleeper.setFlipX(true),
      onRepeat: () => sleeper.setFlipX(false),
    });
    this.time.addEvent({
      delay: 1100,
      loop: true,
      callback: () => {
        const z = this.add.image(sleeper.x + (sleeper.flipX ? -3 : 3), sleeper.y - 17, 'z').setAlpha(0.9);
        this.tweens.add({ targets: z, y: z.y - 18, x: z.x + 6, alpha: 0, duration: 1800, onComplete: () => z.destroy() });
      },
    });

    const prompt = label(this, GAME_W / 2, 150, 'click to fall asleep', { origin: [0.5, 0.5] });
    this.tweens.add({ targets: prompt, alpha: 0.35, duration: 900, yoyo: true, repeat: -1 });

    label(this, GAME_W / 2, GAME_H - 12, 'game off 2026  ·  demo  ·  placeholder art', {
      origin: [0.5, 0.5],
      color: TEXT.dim,
    });
    this.add.image(0, 0, 'vignette').setOrigin(0);

    // Falling asleep winds the music box; the lullaby starts on the next screen.
    const go = () => {
      sfx(this, 'windup');
      this.cameras.main.fadeOut(400, 20, 17, 40);
    };
    this.input.once('pointerdown', go);
    this.input.keyboard?.once('keydown', go);
    // ?mode=turn opens the earlier turn-based puzzle version for comparison.
    const next = new URLSearchParams(location.search).get('mode') === 'turn' ? 'select' : 'dreams';
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(next));
    this.cameras.main.fadeIn(500, 20, 17, 40);
  }
}
