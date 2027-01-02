import { composeMatrix } from "vgpu/scene";
import { SNARE_DIMENSIONS } from "./snareGeometry";

export interface SnareAnimationState {
  leftHitAge: number;
  rightHitAge: number;
  leftEnergy: number;
  rightEnergy: number;
  shellRecoilAge: number;
  shellRecoilEnergy: number;
  clockSec: number;
}

export interface SnareFramePose {
  readonly drumMatrix: Float32Array<ArrayBuffer>;
  readonly leftStickMatrix: Float32Array<ArrayBuffer>;
  readonly rightStickMatrix: Float32Array<ArrayBuffer>;
  readonly leftHitAge: number;
  readonly rightHitAge: number;
  readonly leftEnergy: number;
  readonly rightEnergy: number;
  readonly leftStrike: number;
  readonly rightStrike: number;
  readonly isActive: boolean;
}

const ACTIVE_WINDOW_SEC = 0.72;
const STICK_TIP_Z = 1.44;

export function createSnareAnimationState(): SnareAnimationState {
  return {
    leftHitAge: 10,
    rightHitAge: 10,
    leftEnergy: 0,
    rightEnergy: 0,
    shellRecoilAge: 10,
    shellRecoilEnergy: 0,
    clockSec: 0,
  };
}

export function triggerSnareHit(
  state: SnareAnimationState,
  hand: "L" | "R",
  intensity = 1,
): void {
  const clamped = Math.max(0.25, Math.min(1.25, intensity));
  if (hand === "L") {
    state.leftHitAge = 0;
    state.leftEnergy = clamped;
  } else {
    state.rightHitAge = 0;
    state.rightEnergy = clamped;
  }
  state.shellRecoilAge = 0;
  state.shellRecoilEnergy = Math.max(state.shellRecoilEnergy * 0.4, clamped);
}

export function advanceSnareAnimation(
  state: SnareAnimationState,
  dtSec: number,
): void {
  const dt = Math.max(0, Math.min(0.1, dtSec));
  state.clockSec += dt;
  state.leftHitAge += dt;
  state.rightHitAge += dt;
  state.shellRecoilAge += dt;

  if (state.leftHitAge > ACTIVE_WINDOW_SEC) {
    state.leftEnergy = 0;
  }
  if (state.rightHitAge > ACTIVE_WINDOW_SEC) {
    state.rightEnergy = 0;
  }
  if (state.shellRecoilAge > ACTIVE_WINDOW_SEC) {
    state.shellRecoilEnergy = 0;
  }
}

export function evaluateStickStrikeCurve(ageSec: number, energy: number): number {
  if (energy <= 0 || ageSec < 0 || ageSec > 0.36) return 0;
  const attackSec = 0.022;
  if (ageSec <= attackSec) {
    const t = ageSec / attackSec;
    return energy * (1 - (1 - t) * (1 - t));
  }
  const decay = ageSec - attackSec;
  const rebound = Math.exp(-decay * 13.5) * Math.cos(decay * 19.0);
  return energy * Math.max(-0.12, rebound);
}

function quatYawPitch(yaw: number, pitch: number): [number, number, number, number] {
  const hy = yaw * 0.5;
  const hp = pitch * 0.5;
  const cy = Math.cos(hy);
  const sy = Math.sin(hy);
  const cp = Math.cos(hp);
  const sp = Math.sin(hp);
  return [cy * sp, sy * cp, -sy * sp, cy * cp];
}

function writeStickTransform(
  side: "L" | "R",
  strikeAmount: number,
  reducedMotion: boolean,
  out: Float32Array<ArrayBuffer>,
): void {
  const sign = side === "L" ? 1 : -1;
  const targetX = side === "L" ? SNARE_DIMENSIONS.leftStrikeX : SNARE_DIMENSIONS.rightStrikeX;
  const targetZ = side === "L" ? SNARE_DIMENSIONS.leftStrikeZ : SNARE_DIMENSIONS.rightStrikeZ;

  const yaw = sign * 2.58;
  const hoverPitch = 0.11;
  const impactPitch = 0.30;
  const pitchDelta = reducedMotion ? (impactPitch - hoverPitch) * 0.34 : impactPitch - hoverPitch;
  const pitch = hoverPitch + pitchDelta * strikeAmount;

  const pivotY = SNARE_DIMENSIONS.headY + 0.036 + STICK_TIP_Z * Math.sin(impactPitch);
  const horizLen = STICK_TIP_Z * Math.cos(impactPitch);
  const pivotX = targetX - Math.sin(yaw) * horizLen;
  const pivotZ = targetZ - Math.cos(yaw) * horizLen;

  composeMatrix(
    {
      position: [pivotX, pivotY, pivotZ],
      quaternion: quatYawPitch(yaw, pitch),
      scale: 1,
    },
    out,
  );
}

export function evaluateSnarePose(
  state: SnareAnimationState,
  reducedMotion: boolean,
  scratch: {
    drumMatrix: Float32Array<ArrayBuffer>;
    leftStickMatrix: Float32Array<ArrayBuffer>;
    rightStickMatrix: Float32Array<ArrayBuffer>;
  },
): SnareFramePose {
  const leftStrike = evaluateStickStrikeCurve(state.leftHitAge, state.leftEnergy);
  const rightStrike = evaluateStickStrikeCurve(state.rightHitAge, state.rightEnergy);

  let recoilY = 0;
  let recoilScale = 1;
  if (!reducedMotion && state.shellRecoilEnergy > 0 && state.shellRecoilAge < 0.35) {
    const t = state.shellRecoilAge;
    const impulse = Math.exp(-t * 20) * Math.sin(Math.min(t * 48, Math.PI));
    recoilY = -0.022 * impulse * state.shellRecoilEnergy;
    recoilScale = 1 - 0.012 * impulse * state.shellRecoilEnergy;
  }

  composeMatrix(
    {
      position: [0, recoilY, 0],
      rotation: [0, 0, 0],
      scale: [1 + (1 - recoilScale) * 0.45, recoilScale, 1 + (1 - recoilScale) * 0.45],
    },
    scratch.drumMatrix,
  );

  writeStickTransform("L", leftStrike, reducedMotion, scratch.leftStickMatrix);
  writeStickTransform("R", rightStrike, reducedMotion, scratch.rightStickMatrix);

  const isActive =
    state.leftHitAge < ACTIVE_WINDOW_SEC ||
    state.rightHitAge < ACTIVE_WINDOW_SEC ||
    state.shellRecoilAge < ACTIVE_WINDOW_SEC;

  return {
    drumMatrix: scratch.drumMatrix,
    leftStickMatrix: scratch.leftStickMatrix,
    rightStickMatrix: scratch.rightStickMatrix,
    leftHitAge: state.leftHitAge,
    rightHitAge: state.rightHitAge,
    leftEnergy: state.leftEnergy,
    rightEnergy: state.rightEnergy,
    leftStrike,
    rightStrike,
    isActive,
  };
}
