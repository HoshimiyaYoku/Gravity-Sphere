import RAPIER from '@dimforge/rapier3d-compat';

import { FixedStepRunner } from '../core/FixedStepRunner';
import { SeededRandom } from '../core/SeededRandom';

const WIDTH = 5.6;
const HEIGHT = 4.4;
const PLAY_HALF_WIDTH = 2.55;
const POCKET_COUNT = 5;
const POCKET_WIDTH = (2 * PLAY_HALF_WIDTH) / POCKET_COUNT;
const WINNING_POCKET = 3;
const DIVIDER_TOP = 0.78;
const FLOOR_TOP = 0.12;
const LAUNCH_HEIGHT = 3.94;
const LAUNCH_RANGE = 2.12;
const BALL_RADIUS = 0.125;
const PIN_RADIUS = 0.075;
const STEP_SECONDS = 1 / 120;
const TIMEOUT_STEPS = 8 * 120;

const pins = [
  { y: 3.1, xs: [-1.84, -1.11, -0.38, 0.36, 1.1, 1.85] },
  { y: 2.53, xs: [-2.17, -1.48, -0.74, 0, 0.74, 1.48, 2.17] },
  { y: 1.97, xs: [-1.85, -1.11, -0.38, 0.38, 1.12, 1.85] },
  { y: 1.39, xs: [-2.17, -1.47, -0.74, 0, 0.73, 1.48, 2.17] },
];

export type JpcResult =
  | { status: 'won'; won: true; pocket: number }
  | { status: 'miss'; won: false; pocket: number }
  | { status: 'timeout'; won: false; pocket: null };

function pocketCenter(pocket: number): number {
  return -PLAY_HALF_WIDTH + (pocket - 0.5) * POCKET_WIDTH;
}

function normalizeAim(aim: number): number {
  return Number.isFinite(aim) ? Math.max(-1, Math.min(1, aim)) : 0;
}

/** The fixed timestep, peg geometry, collisions and pocket sensors are shared by view and tests. */
export class JpcPhysics {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly events = new RAPIER.EventQueue(true);
  private readonly pocketByHandle = new Map<number, number>();
  private readonly launchRandom: SeededRandom;
  private ball?: { body: RAPIER.RigidBody; collider: RAPIER.Collider };
  private steps = 0;
  private result: JpcResult | null = null;
  private disposed = false;

  constructor(seed: number) {
    this.launchRandom = new SeededRandom(seed ^ 0x79427ad5);
    this.world.timestep = STEP_SECONDS;

    for (const side of [-1, 1]) {
      this.addBox(side * (PLAY_HALF_WIDTH + 0.06), HEIGHT / 2, 0.06, HEIGHT / 2);
    }
    this.addBox(0, FLOOR_TOP / 2, PLAY_HALF_WIDTH + 0.06, FLOOR_TOP / 2);
    for (const { y, xs } of pins) {
      for (const x of xs) this.addPin(x, y, PIN_RADIUS);
    }
    for (let boundary = 1; boundary < POCKET_COUNT; boundary += 1) {
      const x = -PLAY_HALF_WIDTH + boundary * POCKET_WIDTH;
      this.addBox(x, DIVIDER_TOP / 2, 0.043, DIVIDER_TOP / 2);
      this.addPin(x, DIVIDER_TOP, 0.048);
    }
    for (let pocket = 1; pocket <= POCKET_COUNT; pocket += 1) {
      const sensor = this.world.createCollider(RAPIER.ColliderDesc.cuboid(POCKET_WIDTH / 2 - 0.09, 0.13, 0.3)
        .setTranslation(pocketCenter(pocket), FLOOR_TOP + 0.15, 0)
        .setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS));
      this.pocketByHandle.set(sensor.handle, pocket);
    }
  }

  release(aim: number): boolean {
    if (this.ball || this.disposed) return false;

    const x = normalizeAim(aim) * LAUNCH_RANGE + this.launchRandom.range(-0.08, 0.08);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, LAUNCH_HEIGHT, 0)
      .setLinvel(this.launchRandom.range(-0.34, 0.34), 0, 0)
      .enabledTranslations(true, true, false)
      .enabledRotations(false, false, true)
      .setCcdEnabled(true));
    const collider = this.world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS)
      .setFriction(0.16).setRestitution(0.44), body);
    this.ball = { body, collider };
    return true;
  }

  ballPosition(): { x: number; y: number } | null {
    if (!this.ball || this.disposed) return null;
    const { x, y } = this.ball.body.translation();
    return { x, y };
  }

  step(): JpcResult | null {
    if (!this.ball || this.result || this.disposed) return this.result;

    const ballHandle = this.ball.collider.handle;
    this.world.step(this.events);
    this.steps += 1;

    let pocket: number | undefined;
    this.events.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      const other = a === ballHandle ? b : b === ballHandle ? a : undefined;
      if (other !== undefined) pocket ??= this.pocketByHandle.get(other);
    });
    if (pocket !== undefined) {
      this.result = pocket === WINNING_POCKET
        ? { status: 'won', won: true, pocket }
        : { status: 'miss', won: false, pocket };
    } else if (this.steps >= TIMEOUT_STEPS || this.ball.body.translation().y < -BALL_RADIUS) {
      this.result = { status: 'timeout', won: false, pocket: null };
    }
    return this.result;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.events.free();
    this.world.free();
  }

  private addBox(x: number, y: number, halfWidth: number, halfHeight: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, halfHeight, 0.3)
      .setTranslation(x, y, 0).setFriction(0.18).setRestitution(0.27));
  }

  private addPin(x: number, y: number, radius: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.ball(radius)
      .setTranslation(x, y, 0).setFriction(0.11).setRestitution(0.47));
  }
}

export function createJpcBoard(canvas: HTMLCanvasElement, seed: number, onResult: (result: JpcResult) => void) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('JPC board requires a 2D canvas context.');

  const physics = new JpcPhysics(seed);
  const runner = new FixedStepRunner(STEP_SECONDS, 12);
  let aim = 0;
  let frame: number | undefined;
  let previousFrame: number | undefined;
  let result: JpcResult | null = null;
  let disposed = false;

  function paint(ctx: CanvasRenderingContext2D): void {
    ctx.resetTransform();
    ctx.fillStyle = '#111715';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = Math.min(canvas.width / WIDTH, canvas.height / HEIGHT);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - WIDTH * scale) / 2, (canvas.height - HEIGHT * scale) / 2);
    const surface = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    surface.addColorStop(0, '#24312a');
    surface.addColorStop(1, '#15201c');
    ctx.fillStyle = surface;
    ctx.fillRect(WIDTH / 2 - PLAY_HALF_WIDTH, 0, PLAY_HALF_WIDTH * 2, HEIGHT);

    ctx.fillStyle = '#796343';
    for (const side of [-1, 1]) {
      ctx.fillRect(WIDTH / 2 + side * PLAY_HALF_WIDTH - (side < 0 ? 0.12 : 0), 0, 0.12, HEIGHT);
    }
    ctx.fillRect(WIDTH / 2 - PLAY_HALF_WIDTH, HEIGHT - FLOOR_TOP, PLAY_HALF_WIDTH * 2, FLOOR_TOP);

    for (let pocket = 1; pocket <= POCKET_COUNT; pocket += 1) {
      const center = WIDTH / 2 + pocketCenter(pocket);
      const winning = pocket === WINNING_POCKET;
      const landed = result?.pocket === pocket;
      ctx.fillStyle = landed ? (winning ? '#37695b' : '#55584d') : winning ? '#244439' : '#202b26';
      ctx.fillRect(center - POCKET_WIDTH / 2 + 0.044, HEIGHT - DIVIDER_TOP, POCKET_WIDTH - 0.088, DIVIDER_TOP - FLOOR_TOP);
      ctx.fillStyle = winning ? '#bbfae7' : '#b7b5a0';
      ctx.font = winning ? 'bold 0.23px system-ui' : '0.21px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(winning ? 'JP' : String(pocket), center, HEIGHT - DIVIDER_TOP + 0.22);
      if (pocket < POCKET_COUNT) {
        ctx.fillStyle = '#817252';
        ctx.fillRect(center + POCKET_WIDTH / 2 - 0.043, HEIGHT - DIVIDER_TOP, 0.086, DIVIDER_TOP - FLOOR_TOP);
        circle(ctx, center + POCKET_WIDTH / 2, HEIGHT - DIVIDER_TOP, 0.048, '#817252');
      }
    }

    for (const { y, xs } of pins) {
      for (const x of xs) {
        circle(ctx, WIDTH / 2 + x, HEIGHT - y, PIN_RADIUS, '#b09a70');
        circle(ctx, WIDTH / 2 + x - 0.017, HEIGHT - y - 0.016, 0.027, '#decca2');
      }
    }

    const position = physics.ballPosition();
    const x = WIDTH / 2 + (position?.x ?? aim * LAUNCH_RANGE);
    const y = HEIGHT - (position?.y ?? LAUNCH_HEIGHT);
    if (!position) {
      ctx.beginPath();
      ctx.moveTo(x - 0.093, y - 0.23);
      ctx.lineTo(x, y - 0.14);
      ctx.lineTo(x + 0.093, y - 0.23);
      ctx.strokeStyle = '#9be6ce';
      ctx.lineWidth = 0.032;
      ctx.stroke();
    }

    circle(ctx, x, y, BALL_RADIUS, '#f2c878');
    circle(ctx, x - 0.035, y - 0.04, 0.035, '#fff0b7');
  }

  const resize = (): void => {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width > 0 && height > 0) {
      const nextWidth = Math.round(width * pixelRatio);
      const nextHeight = Math.round(height * pixelRatio);
      if (canvas.width !== nextWidth) canvas.width = nextWidth;
      if (canvas.height !== nextHeight) canvas.height = nextHeight;
    }
    paint(context);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const animate = (timestamp: number): void => {
    if (disposed) return;
    runner.advance(Math.max(0, (timestamp - (previousFrame ?? timestamp)) / 1000), () => {
      result ??= physics.step();
    });
    previousFrame = timestamp;
    paint(context);
    if (result) {
      frame = undefined;
      onResult(result);
      return;
    }
    frame = requestAnimationFrame(animate);
  };

  return {
    setAim(value: number): void {
      if (disposed || physics.ballPosition()) return;
      aim = normalizeAim(value);
      paint(context);
    },
    release(): boolean {
      if (disposed || !physics.release(aim)) return false;
      frame = requestAnimationFrame(animate);
      return true;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      physics.dispose();
    },
  };
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}
