import Phaser from 'phaser';
import { findPath, type Point } from './path';

/** What the Shade needs to know about the world, supplied by the scene. */
export interface ShadeWorld {
  readonly tilesW: number;
  readonly tilesH: number;
  /** Tile coordinate of a world position. */
  tileOf(x: number, y: number): Point;
  /** World position of a tile's centre. */
  centerOf(t: Point): Point;
  /** Solid for the Shade: walls, furniture, sealed doorways. */
  blocked(tx: number, ty: number): boolean;
}

export const SHADE = {
  speed: 44, // the player walks at 70-74: you can outrun it, never lose it
  repathMs: 220,
  catchRadius: 7,
};

/**
 * The Shade: the source of the nightmare. It hunts the dreamer through open
 * doorways (it obeys the same doors you do) and floats, ignoring gravity.
 * When its room shifts it rides along, like everything else in the dream.
 */
export class Shade {
  readonly sprite: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
  readonly eyes: Phaser.GameObjects.Image;
  private path: Point[] | null = null;
  private repathAt = 0;
  private lastTarget = '';
  private frozenUntil = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, 'shade').play('shade-drift');
    this.sprite.body.setAllowGravity(false).setSize(6, 6).setOffset(3, 4);
    this.sprite.setCollideWorldBounds(true);
    this.eyes = scene.add.image(x, y, 'shade_eyes');
    scene.tweens.add({ targets: this.sprite, alpha: 0.75, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  get center(): Point {
    return { x: this.sprite.body.center.x, y: this.sprite.body.center.y };
  }

  get frozen(): boolean {
    return this.sprite.scene.time.now < this.frozenUntil;
  }

  freeze(ms: number): void {
    this.frozenUntil = this.sprite.scene.time.now + ms;
    this.path = null;
  }

  /** Forget the current path, e.g. after the dream was rearranged. */
  invalidate(): void {
    this.path = null;
    this.repathAt = 0;
  }

  update(now: number, target: Point, world: ShadeWorld): void {
    const body = this.sprite.body;
    this.eyes.setPosition(this.sprite.x + Math.sign(target.x - this.sprite.x), this.sprite.y - 1);
    if (this.frozen) {
      body.setVelocity(0, 0);
      this.eyes.setAlpha(0.35);
      return;
    }
    this.eyes.setAlpha(1);

    const from = world.tileOf(body.center.x, body.center.y);
    const to = world.tileOf(target.x, target.y);
    const key = `${to.x},${to.y}`;
    if (now >= this.repathAt || key !== this.lastTarget) {
      this.path = findPath(world.tilesW, world.tilesH, world.blocked, from, to);
      this.repathAt = now + SHADE.repathMs;
      this.lastTarget = key;
    }

    let goal: Point;
    let speed = SHADE.speed;
    if (this.path && this.path.length > 1) {
      // Skip waypoints we've reached; aim for the next tile centre.
      while (this.path.length > 1 && this.path[0]!.x === from.x && this.path[0]!.y === from.y) this.path.shift();
      goal = world.centerOf(this.path[0]!);
    } else if (this.path) {
      goal = target; // same tile: lunge
    } else {
      // No way through: press against the sealed dream, slowly.
      goal = target;
      speed *= 0.4;
    }
    const v = new Phaser.Math.Vector2(goal.x - body.center.x, goal.y - body.center.y);
    if (v.lengthSq() < 0.25) {
      body.setVelocity(0, 0);
    } else {
      v.normalize().scale(speed);
      body.setVelocity(v.x, v.y);
    }
    this.sprite.setFlipX(v.x < 0);
  }

  touches(p: Point): boolean {
    return !this.frozen && Phaser.Math.Distance.Between(p.x, p.y, this.center.x, this.center.y) < SHADE.catchRadius;
  }
}
