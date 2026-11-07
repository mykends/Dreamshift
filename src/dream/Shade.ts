import Phaser from 'phaser';
import { findWeightedPath, type Point } from './path';

/** What the Shade needs to know about the world, supplied by the scene. */
export interface ShadeWorld {
  readonly tilesW: number;
  readonly tilesH: number;
  /** Tile coordinate of a world position. */
  tileOf(x: number, y: number): Point;
  /** World position of a tile's centre. */
  centerOf(t: Point): Point;
  /** Cost to float into a tile: 1 in the open, SHADE.wallCost in a wall, Infinity where it may never go (a lit room). */
  cost(tx: number, ty: number): number;
}

/**
 * Tuning. You walk at 70-74 px/s. The Shade is always slower than you: it adds
 * urgency to your choices, never a chase you have to mash your way out of.
 */
export const SHADE = {
  /** Drifting about while it doesn't know where you are. */
  wander: 14,
  /** Heading for a sound you made (every shift and undo makes one). */
  listen: 22,
  /** Coming for you, once it has seen you. */
  hunt: 30,
  /** It can drift through walls, but slowly: a third of its speed. */
  wallFactor: 0.33,
  /** Pathfinding cost of a wall tile: it prefers doorways when they're not far. */
  wallCost: 3,
  /** When it first sees you, it stops and stares for this long (ms): your time to react. */
  notice: 1100,
  repathMs: 300,
  catchRadius: 6,
  /** How fast it fades in and out of view (per second). */
  fade: 4,
};

/**
 * The Shade: the source of the nightmare. It hunts by sight and sound, and
 * floats through the house, through walls if it must. Where it goes and how
 * fast is decided by the scene (its brain); this is its body.
 */
export class Shade {
  readonly sprite: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
  readonly eyes: Phaser.GameObjects.Image;
  private path: Point[] | null = null;
  private repathAt = 0;
  private lastGoal = '';
  /** 0 hidden .. 1 in view. */
  private vis = 0;
  private visTarget = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, 'shade').play('shade-drift');
    this.sprite.body.setAllowGravity(false).setSize(6, 6).setOffset(3, 4);
    this.sprite.setCollideWorldBounds(true).setAlpha(0);
    this.eyes = scene.add.image(x, y, 'shade_eyes').setAlpha(0);
  }

  get center(): Point {
    return { x: this.sprite.body.center.x, y: this.sprite.body.center.y };
  }

  /** Is it in your field of vision? It fades in and out. */
  show(visible: boolean): void {
    this.visTarget = visible ? 1 : 0;
  }

  get shown(): boolean {
    return this.vis > 0.5;
  }

  /** Forget the current path, e.g. after the dream was rearranged. */
  invalidate(): void {
    this.path = null;
    this.repathAt = 0;
  }

  /** Move toward `goal` at `speed` px/s (slower inside walls). Speed 0: stand still. */
  update(now: number, dt: number, goal: Point, speed: number, look: Point, world: ShadeWorld): void {
    const body = this.sprite.body;
    // fade in / out, and breathe
    this.vis = Phaser.Math.Clamp(this.vis + Math.sign(this.visTarget - this.vis) * SHADE.fade * dt, 0, 1);
    this.sprite.setAlpha(this.vis * (0.8 + 0.2 * Math.sin(now / 350)));
    this.eyes.setAlpha(this.vis).setPosition(this.sprite.x + Math.sign(look.x - this.sprite.x), this.sprite.y - 1);

    if (speed <= 0) {
      body.setVelocity(0, 0);
      return;
    }
    const from = world.tileOf(body.center.x, body.center.y);
    const to = world.tileOf(goal.x, goal.y);
    const key = `${to.x},${to.y}`;
    if (now >= this.repathAt || key !== this.lastGoal) {
      this.path = findWeightedPath(world.tilesW, world.tilesH, (x, y) => world.cost(x, y), from, to);
      this.repathAt = now + SHADE.repathMs;
      this.lastGoal = key;
    }
    if (!this.path) {
      body.setVelocity(0, 0); // nowhere it may go: wait
      return;
    }
    while (this.path.length > 1 && this.path[0]!.x === from.x && this.path[0]!.y === from.y) this.path.shift();
    const next = this.path.length > 1 || (this.path[0] && (this.path[0].x !== from.x || this.path[0].y !== from.y)) ? world.centerOf(this.path[0]!) : goal;
    const v = new Phaser.Math.Vector2(next.x - body.center.x, next.y - body.center.y);
    if (v.lengthSq() < 0.25) {
      body.setVelocity(0, 0);
      return;
    }
    // Inside a wall it moves at a third of its speed.
    const inWall = world.cost(from.x, from.y) > 1;
    v.normalize().scale(speed * (inWall ? SHADE.wallFactor : 1));
    body.setVelocity(v.x, v.y);
    this.sprite.setFlipX(v.x < 0);
  }

  touches(p: Point): boolean {
    return Phaser.Math.Distance.Between(p.x, p.y, this.center.x, this.center.y) < SHADE.catchRadius;
  }
}
