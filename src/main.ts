import Phaser from 'phaser';
import { installAudio } from './audio';
import { BootScene } from './scenes/BootScene';
import { DreamScene } from './scenes/DreamScene';
import { DreamSelectScene } from './scenes/DreamSelectScene';
import { GameScene } from './scenes/GameScene';
import { SelectScene } from './scenes/SelectScene';
import { TitleScene } from './scenes/TitleScene';
import { GAME_H, GAME_W } from './view/constants';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#141128',
  pixelArt: true,
  roundPixels: true,
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, debug: false } },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  // Free-roam dreams are the main game; Select/Game are the earlier turn-based mode (?mode=turn).
  scene: [BootScene, TitleScene, DreamSelectScene, DreamScene, SelectScene, GameScene],
});
installAudio(game); // saved mute setting; M toggles sound anywhere

// Dev builds only: lets test scripts inspect the running game.
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
