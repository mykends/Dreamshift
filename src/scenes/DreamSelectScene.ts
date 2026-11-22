import Phaser from 'phaser';
import { MENU_TRACK, audioSettings, keepMusic, loop, setLevel, sfx } from '../audio';
import { RECIPES } from '../procgen';
import { NIGHT_CLOCK } from '../story';
import { GAME_W, TEXT } from '../view/constants';
import { loadProgress, unlockAll, urlSeed } from '../view/progress';
import { type ControlLayout, controlLayout, setControlLayout } from '../view/settings';
import { label, textButton } from '../view/ui';

const VIEW: Record<string, string> = { side: 'side view', top: 'from above', flipped: 'upside down' };
const ACTS = ['whimsy', 'surreal', 'nightmare'];

export class DreamSelectScene extends Phaser.Scene {
  constructor() {
    super('dreams');
  }

  create(): void {
    this.add.image(0, 0, 'bg_night').setOrigin(0);
    keepMusic(this, MENU_TRACK);
    loop(this, 'clock'); // the nightstand clock, ticking toward seven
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
      // The nightstand clock: it creeps toward seven, the time the Sunday calls came.
      label(this, x + cw - 4, y + 7, NIGHT_CLOCK[i] ?? '', { origin: [1, 0.5], color: TEXT.dim });
      label(this, x + cw / 2, y + 20, dream.name.toLowerCase(), { origin: [0.5, 0.5], color, align: 'center', wrap: cw - 6 });
      const view = dream.card ?? (dream.shade ? (dream.dark ? 'hunted · dark' : 'hunted') : dream.dark ? 'dark' : (VIEW[dream.perspective] ?? ''));
      label(this, x + cw / 2, y + 34, view, { origin: [0.5, 0.5], color: unlocked ? TEXT.frag : TEXT.dim });
      if (unlocked) {
        const frag = progress.fragments.includes(dream.name);
        this.add.image(x + cw / 2, y + ch - 6, frag ? 'icon_fragment_full' : 'icon_fragment_empty').setAlpha(frag ? 1 : 0.4).setScale(0.75);
        const zone = this.add.zone(x, y, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true });
        zone.on('pointerover', () => draw(true)).on('pointerout', () => draw(false));
        zone.on('pointerdown', () => {
          sfx(this, 'confirm');
          this.scene.start('dream', { index: i });
        });
      } else {
        this.add.image(x + cw / 2, y + ch - 8, 'icon_lock').setAlpha(0.6).setScale(0.75);
      }
    });
    // Two layouts: one hand for everything, or one hand moves (IJKL) while the other shifts (Shift + WASD).
    const HELP: Record<ControlLayout, string> = {
      classic: 'wasd / arrows move.  shift + direction shifts the dream.  n: dream it differently',
      split: 'ijkl / arrows move.  shift + wasd shifts the dream.  n: dream it differently',
    };
    const NAME: Record<ControlLayout, string> = { classic: 'controls: wasd  (c to change)', split: 'controls: ijkl + wasd  (c to change)' };
    const help = label(this, GAME_W / 2, 226, HELP[controlLayout()], { origin: [0.5, 0.5], color: TEXT.ui });
    const toggle = () => {
      sfx(this, 'toggle');
      setControlLayout(controlLayout() === 'classic' ? 'split' : 'classic');
      help.setText(HELP[controlLayout()]);
      layoutButton.setText(NAME[controlLayout()]);
    };
    const layoutButton = textButton(this, GAME_W / 2 - 60, 250, NAME[controlLayout()], toggle);
    this.input.keyboard?.on('keydown-C', toggle);
    textButton(this, GAME_W / 2 + 90, 250, 'back', () => this.scene.start('title'));
    this.input.keyboard?.on('keydown-ESC', () => {
      sfx(this, 'back');
      this.scene.start('title');
    });
    // Sound: separate levels for music and effects, in tens. M mutes everything, anywhere.
    this.levelControl(GAME_W / 2 - 110, 238, 'music', 'music');
    this.levelControl(GAME_W / 2 + 10, 238, 'sound', 'sfx');
    const muteText = () => (this.sound.mute ? 'm: sound is off' : 'm: mute');
    const mute = label(this, GAME_W / 2 + 120, 238, muteText(), { origin: [0.5, 0.5], color: TEXT.dim });
    this.input.keyboard?.on('keydown-M', () => mute.setText(muteText()));
    this.add.image(0, 0, 'vignette').setOrigin(0);
    this.cameras.main.fadeIn(300, 20, 17, 40);
  }

  /** "music  -  80%  +": steps of 10%. Changing the sound level plays a shard note so you can hear it. */
  private levelControl(x: number, y: number, name: string, which: 'music' | 'sfx'): void {
    label(this, x, y, name, { origin: [1, 0.5], color: TEXT.dim });
    const value = label(this, x + 30, y, '', { origin: [0.5, 0.5], color: TEXT.ui });
    const show = () => value.setText(`${Math.round(audioSettings()[which] * 100)}%`);
    const step = (d: number) => {
      setLevel(which, audioSettings()[which] + d);
      show();
      if (which === 'sfx') sfx(this, 'shard');
    };
    // Plain hit zones, not textButton: a click sound on top of the preview note would muddy it.
    const button = (bx: number, text: string, d: number) => {
      const t = label(this, bx, y, text, { origin: [0.5, 0.5] }).setPadding(5, 3, 5, 3);
      t.setInteractive({ useHandCursor: true })
        .on('pointerover', () => t.setColor(TEXT.hi))
        .on('pointerout', () => t.setColor(TEXT.ui))
        .on('pointerdown', () => step(d));
    };
    button(x + 8, '-', -0.1);
    button(x + 52, '+', 0.1);
    show();
  }
}
