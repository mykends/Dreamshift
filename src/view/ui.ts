import Phaser from 'phaser';
import { sfx } from '../audio';
import { FONT, TEXT } from './constants';

const click = (scene: Phaser.Scene) => sfx(scene, 'click');

/** Pixel font sizes must stay multiples of 8 to stay crisp. */
export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: { size?: 8 | 16 | 24; color?: string; origin?: [number, number]; align?: string; wrap?: number } = {},
): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, text, {
    fontFamily: FONT,
    fontSize: `${opts.size ?? 8}px`,
    color: opts.color ?? TEXT.ui,
    align: opts.align ?? 'left',
    wordWrap: opts.wrap ? { width: opts.wrap } : undefined,
    lineSpacing: 3,
  });
  t.setOrigin(...(opts.origin ?? [0, 0]));
  return t;
}

/** Text button: brightens on hover. */
export function textButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  size: 8 | 16 = 8,
): Phaser.GameObjects.Text {
  const t = label(scene, x, y, text, { size, origin: [0.5, 0.5] });
  t.setPadding(4, 3, 4, 3);
  t.setInteractive({ useHandCursor: true })
    .on('pointerover', () => t.setColor(TEXT.hi))
    .on('pointerout', () => t.setColor(TEXT.ui))
    .on('pointerdown', () => {
      click(scene);
      onClick();
    });
  return t;
}

/** 9x9 pixel icon with a generous hit area and a tiny key hint underneath. */
export function iconButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  icon: string,
  hint: string,
  onClick: () => void,
): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, icon).setOrigin(0.5);
  const hintText = label(scene, x, y + 9, hint, { origin: [0.5, 0], color: TEXT.dim });
  img.setInteractive({
    hitArea: new Phaser.Geom.Rectangle(-3, -3, 15, 15),
    hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    useHandCursor: true,
  });
  img
    .on('pointerover', () => {
      img.setTint(0xffffff);
      hintText.setColor(TEXT.ui);
    })
    .on('pointerout', () => {
      img.clearTint();
      hintText.setColor(TEXT.dim);
    })
    .on('pointerdown', () => {
      click(scene);
      onClick();
    });
  return img;
}

export const tweenP = (scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> =>
  new Promise((resolve) => {
    scene.tweens.add({ ...config, onComplete: () => resolve() });
  });
