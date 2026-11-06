import Phaser from 'phaser';
import { RECIPES } from '../procgen';
import { GAME_W, TEXT } from '../view/constants';
import { loadProgress, unlockAll, urlSeed } from '../view/progress';
import { label, textButton } from '../view/ui';

const VIEW: Record<string, string> = { side: 'side view', top: 'from above', flipped: 'upside down' };
const ACTS = ['whimsy', 'surreal', 'nightmare'];

export class DreamSelectScene extends Phaser.Scene {
  constructor() {
    super('dreams');
  }

  create(): void {
    this.add.image(0, 0, 'bg_night').setOrigin(0);
    const progress = loadProgress();
    label(this, GAME_W / 2, 18, 'TONIGHT\'S DREAMS', { size: 16, origin: [0.5, 0.5], color: TEXT.hi });
    const forced = urlSeed();
    label(this, GAME_W / 2, 34, forced === null ? 'every dream is different every night' : `every dream on seed ${forced}`, { origin: [0.5, 0.5], color: TEXT.frag });

    // Five dreams per act, one act per row.
    const cw = 80;
    const ch = 50;
    const gx = 6;
    const gy = 8;
    const x0 = (GAME_W - (5 * cw + 4 * gx)) / 2 + 14;
    const y0 = 48;
    RECIPES.forEach((dream, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      if (col === 0) label(this, x0 - 8, y0 + row * (ch + gy) + ch / 2, ACTS[row] ?? '', { origin: [0.5, 0.5], color: TEXT.dim }).setRotation(-Math.PI / 2);
      const done = progress.completed.includes(dream.name);
      const unlocked = unlockAll() || i === 0 || progress.completed.includes(RECIPES[i - 1]!.name);
      const x = x0 + col * (cw + gx);
      const y = y0 + row * (ch + gy);
      const g = this.add.graphics();
      const draw = (hover: boolean) => {
        g.clear();
        g.fillStyle(0x221d42, unlocked ? 1 : 0.5).fillRect(x, y, cw, ch);
        g.lineStyle(1, hover ? 0xffffff : done ? 0xffe9a8 : unlocked ? 0x8d7aa6 : 0x3a3468).strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      };
      draw(false);
      const color = unlocked ? (done ? TEXT.sun : TEXT.ui) : TEXT.dim;
      label(this, x + 5, y + 7, String(i + 1), { origin: [0, 0.5], color });
      const seed = forced ?? progress.seeds[dream.id];
      if (unlocked && seed) label(this, x + cw - 4, y + 7, `#${seed}`, { origin: [1, 0.5], color: TEXT.dim });
      label(this, x + cw / 2, y + 20, dream.name.toLowerCase(), { origin: [0.5, 0.5], color, align: 'center', wrap: cw - 6 });
      const view = dream.shade ? (dream.dark ? 'hunted · dark' : 'hunted') : dream.dark ? 'dark' : (VIEW[dream.perspective] ?? '');
      label(this, x + cw / 2, y + 34, view, { origin: [0.5, 0.5], color: unlocked ? TEXT.frag : TEXT.dim });
      if (unlocked) {
        const frag = progress.fragments.includes(dream.name);
        this.add.image(x + cw / 2, y + ch - 6, frag ? 'icon_fragment_full' : 'icon_fragment_empty').setAlpha(frag ? 1 : 0.4).setScale(0.75);
        const zone = this.add.zone(x, y, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true });
        zone.on('pointerover', () => draw(true)).on('pointerout', () => draw(false));
        zone.on('pointerdown', () => this.scene.start('dream', { index: i }));
      } else {
        this.add.image(x + cw / 2, y + ch - 8, 'icon_lock').setAlpha(0.6).setScale(0.75);
      }
    });
    label(this, GAME_W / 2, 230, 'wasd / arrows move.  shift + direction shifts the dream.  n: dream it differently', { origin: [0.5, 0.5], color: TEXT.ui });
    textButton(this, GAME_W / 2, 252, 'back', () => this.scene.start('title'));
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('title'));
    this.add.image(0, 0, 'vignette').setOrigin(0);
    this.cameras.main.fadeIn(300, 20, 17, 40);
  }
}
