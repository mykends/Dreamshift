import Phaser from 'phaser';
import {
  type Action,
  type Axis,
  type GameState,
  type RoomId,
  type ShiftAction,
  type TurnResult,
  E,
  N,
  S,
  W,
  isLineLocked,
  parseLevel,
  positionOf,
  Session,
} from '../logic';
import { LEVELS } from '../levels';
import { CELL, FEET_Y, GAME_H, GAME_W, ROOM_MID_X, T, TEXT } from '../view/constants';
import { recordWin } from '../view/progress';
import { buildRoomView, type RoomView } from '../view/RoomView';
import { iconButton, label, textButton, tweenP } from '../view/ui';

const BOARD_TOP = 24; // below the HUD
const BOARD_BOTTOM = GAME_H - 18; // above the hint line

export class GameScene extends Phaser.Scene {
  private index = 0;
  private session!: Session;
  private seed = 0;

  private board!: Phaser.GameObjects.Container;
  private rooms = new Map<RoomId, RoomView>();
  private walker!: Phaser.GameObjects.Sprite;
  private highlight!: Phaser.GameObjects.Graphics;
  private arrows: Phaser.GameObjects.Image[] = [];
  private fragIcon?: Phaser.GameObjects.Image;
  private ox = 0;
  private oy = 0;

  private busy = false;
  private queued: Action | null = null;
  private overlay?: Phaser.GameObjects.Container;

  constructor() {
    super('game');
  }

  init(data: { index?: number }): void {
    this.index = data.index ?? 0;
    this.rooms = new Map();
    this.arrows = [];
    this.busy = false;
    this.queued = null;
    this.overlay = undefined;
  }

  create(): void {
    const level = LEVELS[this.index]!;
    this.session = new Session(parseLevel(level));
    this.seed = this.index + 1;
    const s = this.session.state;

    this.add.image(0, 0, 'bg_night').setOrigin(0);

    // Board placement: centred in the play area.
    this.ox = Math.round((GAME_W - s.width * CELL) / 2);
    this.oy = Math.round(BOARD_TOP + (BOARD_BOTTOM - BOARD_TOP - s.height * CELL) / 2);

    // Soft shadow + frame behind the house.
    const back = this.add.graphics();
    back.fillStyle(0x0c0a1c, 0.55).fillRect(this.ox - 3, this.oy - 2, s.width * CELL + 6, s.height * CELL + 6);

    this.board = this.add.container(this.ox, this.oy);
    const maskShape = this.make.graphics({}, false).fillRect(this.ox, this.oy, s.width * CELL, s.height * CELL);
    this.board.setMask(maskShape.createGeometryMask());

    for (const room of s.rooms) {
      const view = buildRoomView(this, room, this.seed, true);
      this.rooms.set(room.id, view);
      this.board.add(view.container);
    }
    this.walker = this.add.sprite(0, 0, 'sleeper').setOrigin(0.5, 1).play('sleeper-idle');
    this.board.add(this.walker);

    this.highlight = this.add.graphics();
    this.buildArrows();
    this.buildHud(level.name, level.hint);
    this.add.image(0, 0, 'vignette').setOrigin(0);

    this.sync(s);
    this.startAmbience();

    const kb = this.input.keyboard!;
    kb.on('keydown-Z', () => this.undo());
    kb.on('keydown-R', () => this.restart());
    kb.on('keydown-SPACE', () => this.request({ type: 'wait' }));
    kb.on('keydown-ESC', () => this.scene.start('select'));
    kb.on('keydown-ENTER', () => this.session.state.status === 'won' && this.next());
    kb.on('keydown-N', () => this.session.state.status === 'won' && this.next());

    this.cameras.main.fadeIn(350, 20, 17, 40);
  }

  // ------------------------------------------------------------------ layout helpers

  private cellXY(x: number, y: number): { x: number; y: number } {
    return { x: x * CELL, y: y * CELL };
  }

  private walkerXY(x: number, y: number): { x: number; y: number } {
    return { x: x * CELL + ROOM_MID_X, y: y * CELL + FEET_Y };
  }

  /** Snap every view to the state, with no animation. */
  private sync(s: GameState): void {
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const view = this.rooms.get(s.cells[y]![x]!)!;
        view.container.setPosition(x * CELL, y * CELL);
      }
    }
    for (const view of this.rooms.values()) view.fragment?.setVisible(!s.fragmentCollected).setAlpha(1).setScale(1);
    const p = positionOf(s, s.walker.room);
    this.walker.setPosition(this.walkerXY(p.x, p.y).x, this.walkerXY(p.x, p.y).y);
    if (s.walker.facing === E) this.walker.setFlipX(false);
    if (s.walker.facing === W) this.walker.setFlipX(true);
    if (s.status !== 'won') this.walker.play('sleeper-idle', true);
    this.board.bringToTop(this.walker);
    this.refreshArrows(s);
    this.fragIcon?.setTexture(s.fragmentCollected ? 'icon_fragment_full' : 'icon_fragment_empty');
  }

  // ------------------------------------------------------------------ arrows

  private buildArrows(): void {
    const s = this.session.state;
    const w = s.width * CELL;
    const h = s.height * CELL;
    const make = (axis: Axis, index: number, delta: 1 | -1, x: number, y: number, angle: number) => {
      const img = this.add.image(x, y, 'arrow').setOrigin(0.5).setAngle(angle);
      img.setData('line', { axis, index, delta });
      img.setInteractive({
        hitArea: new Phaser.Geom.Rectangle(-3, -3, 13, 13),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      });
      img.on('pointerover', () => this.hoverLine(axis, index, img));
      img.on('pointerout', () => this.hoverLine(null, 0, img));
      img.on('pointerdown', () => this.request({ type: 'shift', axis, index, delta }));
      this.arrows.push(img);
    };
    for (let y = 0; y < s.height; y++) {
      const cy = this.oy + y * CELL + CELL / 2;
      make('row', y, -1, this.ox - 9, cy, 180);
      make('row', y, 1, this.ox + w + 8, cy, 0);
    }
    for (let x = 0; x < s.width; x++) {
      const cx = this.ox + x * CELL + CELL / 2;
      make('col', x, -1, cx, this.oy - 9, -90);
      make('col', x, 1, cx, this.oy + h + 9, 90);
    }
  }

  private refreshArrows(s: GameState): void {
    for (const img of this.arrows) {
      const line = img.getData('line') as ShiftAction;
      const locked = isLineLocked(s, line.axis, line.index);
      const playing = s.status === 'playing';
      img.setTexture(locked ? 'icon_lock' : 'arrow');
      img.setAngle(locked ? 0 : line.axis === 'row' ? (line.delta > 0 ? 0 : 180) : line.delta > 0 ? 90 : -90);
      img.setAlpha(locked ? 0.35 : playing ? 0.85 : 0.25);
      if (locked || !playing) img.disableInteractive();
      else img.setInteractive();
    }
  }

  private hoverLine(axis: Axis | null, index: number, img: Phaser.GameObjects.Image): void {
    this.highlight.clear();
    if (axis === null) {
      img.clearTint();
      return;
    }
    img.setTint(0xffffff);
    const s = this.session.state;
    this.highlight.fillStyle(0xffffff, 0.12);
    if (axis === 'row') this.highlight.fillRect(this.ox, this.oy + index * CELL, s.width * CELL, CELL);
    else this.highlight.fillRect(this.ox + index * CELL, this.oy, CELL, s.height * CELL);
  }

  // ------------------------------------------------------------------ HUD

  private buildHud(name: string, hint?: string): void {
    label(this, 10, 8, `${this.index + 1}  ${name.toUpperCase()}`, { color: TEXT.hi });
    if (this.session.state.rooms.some((r) => r.fragment)) {
      this.fragIcon = this.add.image(10 + 4, 24, 'icon_fragment_empty').setOrigin(0, 0.5);
    }
    const y = 11;
    iconButton(this, GAME_W - 82, y, 'icon_undo', 'z', () => this.undo());
    iconButton(this, GAME_W - 60, y, 'icon_restart', 'r', () => this.restart());
    iconButton(this, GAME_W - 38, y, 'icon_wait', 'spc', () => this.request({ type: 'wait' }));
    iconButton(this, GAME_W - 14, y, 'icon_menu', 'esc', () => this.scene.start('select'));
    if (hint) label(this, GAME_W / 2, GAME_H - 10, hint.toLowerCase(), { origin: [0.5, 0.5], color: TEXT.ui });
  }

  // ------------------------------------------------------------------ ambience

  private startAmbience(): void {
    // Sleepy Zs drift up from the walker.
    this.time.addEvent({
      delay: 1300,
      loop: true,
      callback: () => {
        if (this.busy || this.session.state.status !== 'playing') return;
        const wx = this.board.x + this.walker.x + (this.walker.flipX ? -3 : 3);
        const z = this.add.image(wx, this.board.y + this.walker.y - 17, 'z').setAlpha(0.85);
        this.tweens.add({ targets: z, y: z.y - 14, x: z.x + 5, alpha: 0, duration: 1600, onComplete: () => z.destroy() });
      },
    });
    // Lamps flicker now and then, the way they do in dreams.
    this.time.addEvent({
      delay: 1700,
      loop: true,
      callback: () => {
        const lights = [...this.rooms.values()].flatMap((v) => v.lights);
        const l = Phaser.Utils.Array.GetRandom(lights) as Phaser.GameObjects.Image | null;
        if (!l) return;
        this.tweens.add({ targets: l, alpha: 0.25, duration: 60, yoyo: true, repeat: Phaser.Math.Between(0, 2) });
      },
    });
  }

  // ------------------------------------------------------------------ turns

  private request(action: Action): void {
    if (this.session.state.status !== 'playing') return;
    if (this.busy) {
      this.queued = action; // buffer one input so fast players aren't ignored
      return;
    }
    const result = this.session.act(action);
    if (!result) return;
    void this.play(result);
  }

  private async play(result: TurnResult): Promise<void> {
    this.busy = true;
    this.refreshArrows(result.after);
    if (result.action.type === 'shift') await this.animateSlide(result.before, result.action);
    await this.animateStep(result);
    if (result.collectedFragment) this.collectFragment(result);
    this.sync(result.after);
    this.busy = false;

    if (result.after.status === 'won') {
      await this.win(result.after);
      return;
    }
    const q = this.queued;
    this.queued = null;
    if (q) this.request(q);
  }

  private async animateSlide(before: GameState, a: ShiftAction): Promise<void> {
    const n = a.axis === 'row' ? before.width : before.height;
    const ids = Array.from({ length: n }, (_, i) =>
      a.axis === 'row' ? before.cells[a.index]![i]! : before.cells[i]![a.index]!,
    );
    const at = (i: number) => (a.axis === 'row' ? this.cellXY(i, a.index) : this.cellXY(a.index, i));
    const walkerIdx = ids.indexOf(before.walker.room);
    const jobs: Promise<void>[] = [];
    const temp: Phaser.GameObjects.GameObject[] = [];
    const tween = (targets: object, to: { x: number; y: number }, dy = 0) =>
      jobs.push(tweenP(this, { targets, x: to.x, y: to.y + dy, duration: T.slide, ease: 'Sine.easeInOut' }));

    ids.forEach((id, i) => {
      const view = this.rooms.get(id)!;
      const j = i + a.delta;
      tween(view.container, at(j));
      if (j < 0 || j >= n) {
        // The room leaving one edge also enters from the other: animate a twin.
        const twin = buildRoomView(this, before.rooms[id]!, this.seed, !before.fragmentCollected);
        const from = at(j < 0 ? n : -1);
        twin.container.setPosition(from.x, from.y);
        this.board.add(twin.container);
        temp.push(twin.container);
        tween(twin.container, at(j < 0 ? n - 1 : 0));
        if (i === walkerIdx) {
          const ghost = this.add.sprite(0, 0, 'sleeper', this.walker.frame.name).setOrigin(0.5, 1).setFlipX(this.walker.flipX);
          ghost.setPosition(from.x + ROOM_MID_X, from.y + FEET_Y);
          this.board.add(ghost);
          temp.push(ghost);
          const dest = at(j < 0 ? n - 1 : 0);
          tween(ghost, { x: dest.x + ROOM_MID_X, y: dest.y + FEET_Y });
        }
      }
    });
    if (walkerIdx >= 0) {
      const dest = at(walkerIdx + a.delta);
      tween(this.walker, { x: dest.x + ROOM_MID_X, y: dest.y + FEET_Y });
    }
    this.board.bringToTop(this.walker);
    await Promise.all(jobs);
    temp.forEach((o) => o.destroy());
  }

  private async animateStep(r: TurnResult): Promise<void> {
    const from = positionOf(r.afterShift, r.afterShift.walker.room);
    // Re-snap: after a wrap the real walker is off-board; its twin carried the look.
    const p0 = this.walkerXY(from.x, from.y);
    this.walker.setPosition(p0.x, p0.y);
    this.sync(r.afterShift);

    if (r.walkerStep === null) {
      // Nowhere to go: a sleepy little sway.
      await tweenP(this, { targets: this.walker, x: p0.x + (this.walker.flipX ? -1 : 1), duration: T.bump, yoyo: true });
      return;
    }
    const to = positionOf(r.after, r.after.walker.room);
    const p1 = this.walkerXY(to.x, to.y);
    if (r.walkerStep === N || r.walkerStep === S) {
      this.walker.play('sleeper-climb');
      await tweenP(this, { targets: this.walker, x: p1.x, y: p1.y, duration: T.climb, ease: 'Sine.easeInOut' });
    } else {
      this.walker.setFlipX(r.walkerStep === W);
      this.walker.play('sleeper-walk');
      await tweenP(this, { targets: this.walker, x: p1.x, y: p1.y, duration: T.walk });
    }
    this.walker.play('sleeper-idle');
  }

  private collectFragment(r: TurnResult): void {
    const view = [...this.rooms.values()].find((v) => v.fragment);
    const frag = view?.fragment;
    if (!frag) return;
    const wx = this.board.x + view.container.x + frag.x;
    const wy = this.board.y + view.container.y + frag.y;
    frag.setVisible(false);
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const p = this.add.rectangle(wx, wy, 1, 1, 0xff9ad5);
      this.tweens.add({
        targets: p,
        x: wx + Math.cos(angle) * 14,
        y: wy + Math.sin(angle) * 14,
        alpha: 0,
        duration: 500,
        ease: 'Cubic.easeOut',
        onComplete: () => p.destroy(),
      });
    }
    if (this.fragIcon) {
      this.fragIcon.setTexture('icon_fragment_full');
      this.tweens.add({ targets: this.fragIcon, scale: 2, duration: 140, yoyo: true });
    }
    void r;
  }

  // ------------------------------------------------------------------ undo / restart

  private undo(): void {
    if (this.busy || this.overlay) return;
    if (!this.session.undo()) return;
    this.cameras.main.flash(T.rewind, 60, 50, 110);
    this.sync(this.session.state);
  }

  private restart(): void {
    if (this.busy) return;
    this.overlay?.destroy();
    this.overlay = undefined;
    this.session.restart();
    this.cameras.main.flash(T.rewind * 2, 60, 50, 110);
    this.sync(this.session.state);
  }

  // ------------------------------------------------------------------ win

  private async win(s: GameState): Promise<void> {
    const level = LEVELS[this.index]!;
    recordWin(level.name, s.fragmentCollected);
    this.walker.setFrame(7).anims.stop();
    this.cameras.main.flash(600, 255, 233, 168);
    await tweenP(this, { targets: this.walker, y: this.walker.y - 3, duration: 300, yoyo: true });

    const c = this.add.container(0, 0);
    this.overlay = c;
    const shade = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x141128, 0.86).setOrigin(0);
    c.add(shade);
    const last = this.index === LEVELS.length - 1;
    c.add(label(this, GAME_W / 2, 78, 'you woke up', { size: 16, origin: [0.5, 0.5], color: TEXT.sun }));
    if (s.fragmentCollected && level.memory) {
      c.add(this.add.image(GAME_W / 2, 106, 'icon_fragment_full'));
      c.add(label(this, GAME_W / 2, 122, level.memory.toLowerCase(), { origin: [0.5, 0], color: TEXT.frag, align: 'center', wrap: 300 }));
    } else if (level.memory) {
      c.add(this.add.image(GAME_W / 2, 106, 'icon_fragment_empty').setAlpha(0.6));
      c.add(label(this, GAME_W / 2, 122, 'a memory slipped past you', { origin: [0.5, 0], color: TEXT.dim }));
    }
    if (last) {
      c.add(label(this, GAME_W / 2, 160, 'end of the demo. thank you for dreaming with us.', { origin: [0.5, 0.5], color: TEXT.ui }));
      c.add(textButton(this, GAME_W / 2 - 50, 192, 'levels', () => this.scene.start('select')));
      c.add(textButton(this, GAME_W / 2 + 50, 192, 'title', () => this.scene.start('title')));
    } else {
      c.add(textButton(this, GAME_W / 2 + 50, 176, 'next  >', () => this.next(), 16));
      c.add(textButton(this, GAME_W / 2 - 60, 176, 'retry', () => this.restart()));
      c.add(label(this, GAME_W / 2, 204, 'enter: next   r: retry   esc: levels', { origin: [0.5, 0.5], color: TEXT.dim }));
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 400 });
  }

  private next(): void {
    if (this.index + 1 >= LEVELS.length) {
      this.scene.start('select');
      return;
    }
    this.cameras.main.fadeOut(300, 20, 17, 40);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart({ index: this.index + 1 }));
  }
}
