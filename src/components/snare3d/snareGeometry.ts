export interface ProceduralMeshData {
  readonly vertices: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  readonly vertexCount: number;
  readonly indexCount: number;
}

export interface SnareSceneGeometries {
  readonly body: ProceduralMeshData;
  readonly head: ProceduralMeshData;
  readonly stick: ProceduralMeshData;
  readonly shadow: ProceduralMeshData;
}

export const SNARE_MATERIALS = {
  shell: 0,
  chrome: 1,
  rubber: 2,
  brass: 3,
  collar: 4,
  head: 5,
  wood: 6,
  washer: 7,
  wire: 8,
} as const;

export const SNARE_DIMENSIONS = {
  shellRadius: 1.0,
  shellHalfHeight: 0.392,
  headY: 0.394,
  headRadius: 0.972,
  lugCount: 10,
  leftStrikeX: -0.20,
  leftStrikeZ: -0.03,
  rightStrikeX: 0.20,
  rightStrikeZ: -0.03,
} as const;

export const SNARE_CAMERA = {
  target: [0, 0.08, 0.24] as const,
  yaw: 0,
  pitch: 0.78,
  distance: 3.85,
  fov: 38,
  aspectRatio: 1000 / 480,
} as const;

interface MeshBuilder {
  verts: number[];
  idxs: number[];
  vertCount: number;
}

function createBuilder(): MeshBuilder {
  return { verts: [], idxs: [], vertCount: 0 };
}

function pushVertex(
  b: MeshBuilder,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  matId: number,
): number {
  const len = Math.hypot(nx, ny, nz) || 1;
  const idx = b.vertCount;
  b.verts.push(px, py, pz, nx / len, ny / len, nz / len, u, v, matId);
  b.vertCount += 1;
  return idx;
}

function finalizeMesh(b: MeshBuilder): ProceduralMeshData {
  return {
    vertices: new Float32Array(b.verts),
    indices: new Uint32Array(b.idxs),
    vertexCount: b.vertCount,
    indexCount: b.idxs.length,
  };
}

interface LathePoint {
  readonly r: number;
  readonly y: number;
  readonly sharp?: boolean;
}

function addLathe(
  b: MeshBuilder,
  profile: readonly LathePoint[],
  segments: number,
  matId: number,
): void {
  const pts: { r: number; y: number; nr: number; ny: number; v: number }[] = [];
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i]!;
    const c = profile[i + 1]!;
    const len = Math.hypot(c.r - a.r, c.y - a.y);
    segLens.push(len);
    totalLen += len;
  }
  const safeTotal = totalLen || 1;
  let accum = 0;

  for (let i = 0; i < profile.length; i++) {
    const curr = profile[i]!;
    const prev = i > 0 ? profile[i - 1]! : null;
    const next = i < profile.length - 1 ? profile[i + 1]! : null;
    if (i > 0) accum += segLens[i - 1] ?? 0;
    const vCoord = accum / safeTotal;

    const segNormal = (p0: LathePoint, p1: LathePoint): [number, number] => {
      const dr = p1.r - p0.r;
      const dy = p1.y - p0.y;
      const l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    };

    if (curr.sharp && prev && next) {
      const [nr0, ny0] = segNormal(prev, curr);
      const [nr1, ny1] = segNormal(curr, next);
      pts.push({ r: curr.r, y: curr.y, nr: nr0, ny: ny0, v: vCoord });
      pts.push({ r: curr.r, y: curr.y, nr: nr1, ny: ny1, v: vCoord });
    } else {
      let nr = 0;
      let ny = 0;
      if (prev) {
        const [a, c] = segNormal(prev, curr);
        nr += a;
        ny += c;
      }
      if (next) {
        const [a, c] = segNormal(curr, next);
        nr += a;
        ny += c;
      }
      const l = Math.hypot(nr, ny) || 1;
      pts.push({ r: curr.r, y: curr.y, nr: nr / l, ny: ny / l, v: vCoord });
    }
  }

  const ringCount = pts.length;
  const base = b.vertCount;
  for (let s = 0; s <= segments; s++) {
    const u = s / segments;
    const angle = u * Math.PI * 2;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    for (let j = 0; j < ringCount; j++) {
      const p = pts[j]!;
      pushVertex(
        b,
        p.r * sinA,
        p.y,
        p.r * cosA,
        p.nr * sinA,
        p.ny,
        p.nr * cosA,
        u,
        p.v,
        matId,
      );
    }
  }

  for (let s = 0; s < segments; s++) {
    for (let j = 0; j < ringCount - 1; j++) {
      const pCurr = pts[j]!;
      const pNext = pts[j + 1]!;
      if (Math.abs(pCurr.r - pNext.r) < 1e-6 && Math.abs(pCurr.y - pNext.y) < 1e-6) {
        continue;
      }
      const i00 = base + s * ringCount + j;
      const i10 = base + (s + 1) * ringCount + j;
      const i11 = base + (s + 1) * ringCount + (j + 1);
      const i01 = base + s * ringCount + (j + 1);
      b.idxs.push(i00, i10, i11, i00, i11, i01);
    }
  }
}

interface RadialBasis {
  readonly sinA: number;
  readonly cosA: number;
}

function makeBasis(angle: number): RadialBasis {
  return { sinA: Math.sin(angle), cosA: Math.cos(angle) };
}

function radialPoint(basis: RadialBasis, radial: number, tangent: number, y: number): [number, number, number] {
  return [
    radial * basis.sinA + tangent * basis.cosA,
    y,
    radial * basis.cosA - tangent * basis.sinA,
  ];
}

function radialDir(basis: RadialBasis, radial: number, tangent: number, y: number): [number, number, number] {
  return [
    radial * basis.sinA + tangent * basis.cosA,
    y,
    radial * basis.cosA - tangent * basis.sinA,
  ];
}

function addOrientedBox(
  b: MeshBuilder,
  basis: RadialBasis,
  rCenter: number,
  tCenter: number,
  yCenter: number,
  rSize: number,
  tSize: number,
  ySize: number,
  matId: number,
  tiltRadialY = 0,
): void {
  const hr = rSize * 0.5;
  const ht = tSize * 0.5;
  const hy = ySize * 0.5;
  const cosT = Math.cos(tiltRadialY);
  const sinT = Math.sin(tiltRadialY);

  const transformLocal = (lr: number, lt: number, ly: number): [number, number, number] => {
    const rr = lr * cosT - ly * sinT + rCenter;
    const yy = lr * sinT + ly * cosT + yCenter;
    return radialPoint(basis, rr, lt + tCenter, yy);
  };

  const transformNorm = (lr: number, lt: number, ly: number): [number, number, number] => {
    const rr = lr * cosT - ly * sinT;
    const yy = lr * sinT + ly * cosT;
    return radialDir(basis, rr, lt, yy);
  };

  const faces: {
    norm: [number, number, number];
    corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  }[] = [
    {
      norm: [1, 0, 0],
      corners: [
        [hr, -ht, -hy],
        [hr, ht, -hy],
        [hr, ht, hy],
        [hr, -ht, hy],
      ],
    },
    {
      norm: [-1, 0, 0],
      corners: [
        [-hr, ht, -hy],
        [-hr, -ht, -hy],
        [-hr, -ht, hy],
        [-hr, ht, hy],
      ],
    },
    {
      norm: [0, 1, 0],
      corners: [
        [hr, ht, -hy],
        [-hr, ht, -hy],
        [-hr, ht, hy],
        [hr, ht, hy],
      ],
    },
    {
      norm: [0, -1, 0],
      corners: [
        [-hr, -ht, -hy],
        [hr, -ht, -hy],
        [hr, -ht, hy],
        [-hr, -ht, hy],
      ],
    },
    {
      norm: [0, 0, 1],
      corners: [
        [hr, -ht, hy],
        [hr, ht, hy],
        [-hr, ht, hy],
        [-hr, -ht, hy],
      ],
    },
    {
      norm: [0, 0, -1],
      corners: [
        [-hr, -ht, -hy],
        [-hr, ht, -hy],
        [hr, ht, -hy],
        [hr, -ht, -hy],
      ],
    },
  ];

  for (const face of faces) {
    const [nx, ny, nz] = transformNorm(face.norm[0], face.norm[1], face.norm[2]);
    const base = b.vertCount;
    const uvs: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (let i = 0; i < 4; i++) {
      const c = face.corners[i]!;
      const [px, py, pz] = transformLocal(c[0], c[1], c[2]);
      const [u, v] = uvs[i]!;
      pushVertex(b, px, py, pz, nx, ny, nz, u, v, matId);
    }
    b.idxs.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function addVerticalCylinder(
  b: MeshBuilder,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  segments: number,
  matId: number,
  capBottom = true,
  capTop = true,
): void {
  const dy = y1 - y0;
  const dr = r1 - r0;
  const slopeLen = Math.hypot(dy, dr) || 1;
  const nr = dy / slopeLen;
  const ny = -dr / slopeLen;

  const sideBase = b.vertCount;
  for (let s = 0; s <= segments; s++) {
    const u = s / segments;
    const a = u * Math.PI * 2;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    pushVertex(b, cx + r0 * sinA, y0, cz + r0 * cosA, nr * sinA, ny, nr * cosA, u, 0, matId);
    pushVertex(b, cx + r1 * sinA, y1, cz + r1 * cosA, nr * sinA, ny, nr * cosA, u, 1, matId);
  }
  for (let s = 0; s < segments; s++) {
    const i00 = sideBase + s * 2;
    const i01 = i00 + 1;
    const i10 = i00 + 2;
    const i11 = i00 + 3;
    b.idxs.push(i00, i10, i11, i00, i11, i01);
  }

  if (capTop && r1 > 0) {
    const centerIdx = pushVertex(b, cx, y1, cz, 0, 1, 0, 0.5, 0.5, matId);
    const ringBase = b.vertCount;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      pushVertex(b, cx + r1 * sinA, y1, cz + r1 * cosA, 0, 1, 0, 0.5 + 0.5 * sinA, 0.5 + 0.5 * cosA, matId);
    }
    for (let s = 0; s < segments; s++) {
      b.idxs.push(centerIdx, ringBase + s + 1, ringBase + s);
    }
  }

  if (capBottom && r0 > 0) {
    const centerIdx = pushVertex(b, cx, y0, cz, 0, -1, 0, 0.5, 0.5, matId);
    const ringBase = b.vertCount;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      pushVertex(b, cx + r0 * sinA, y0, cz + r0 * cosA, 0, -1, 0, 0.5 + 0.5 * sinA, 0.5 + 0.5 * cosA, matId);
    }
    for (let s = 0; s < segments; s++) {
      b.idxs.push(centerIdx, ringBase + s, ringBase + s + 1);
    }
  }
}

function addRadialCylinder(
  b: MeshBuilder,
  basis: RadialBasis,
  r0: number,
  r1: number,
  tCenter: number,
  yCenter: number,
  radius: number,
  segments: number,
  matId: number,
  capOuter = true,
): void {
  const base = b.vertCount;
  for (let s = 0; s <= segments; s++) {
    const u = s / segments;
    const a = u * Math.PI * 2;
    const ct = Math.cos(a);
    const cy = Math.sin(a);
    const [n0x, n0y, n0z] = radialDir(basis, 0, ct, cy);
    const [p0x, p0y, p0z] = radialPoint(basis, r0, tCenter + radius * ct, yCenter + radius * cy);
    const [p1x, p1y, p1z] = radialPoint(basis, r1, tCenter + radius * ct, yCenter + radius * cy);
    pushVertex(b, p0x, p0y, p0z, n0x, n0y, n0z, u, 0, matId);
    pushVertex(b, p1x, p1y, p1z, n0x, n0y, n0z, u, 1, matId);
  }
  for (let s = 0; s < segments; s++) {
    const i00 = base + s * 2;
    const i01 = i00 + 1;
    const i10 = i00 + 2;
    const i11 = i00 + 3;
    b.idxs.push(i00, i01, i11, i00, i11, i10);
  }

  if (capOuter) {
    const [nx, ny, nz] = radialDir(basis, 1, 0, 0);
    const [cx, cy, cz] = radialPoint(basis, r1, tCenter, yCenter);
    const centerIdx = pushVertex(b, cx, cy, cz, nx, ny, nz, 0.5, 0.5, matId);
    const ringBase = b.vertCount;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const ct = Math.cos(a);
      const sy = Math.sin(a);
      const [px, py, pz] = radialPoint(basis, r1, tCenter + radius * ct, yCenter + radius * sy);
      pushVertex(b, px, py, pz, nx, ny, nz, 0.5 + 0.5 * ct, 0.5 + 0.5 * sy, matId);
    }
    for (let s = 0; s < segments; s++) {
      b.idxs.push(centerIdx, ringBase + s, ringBase + s + 1);
    }
  }
}

function addShellAndHoops(b: MeshBuilder): void {
  const segs = 72;

  const shellProfile: LathePoint[] = [
    { r: 0.968, y: -0.392 },
    { r: 0.996, y: -0.376, sharp: true },
    { r: 0.996, y: -0.068 },
    { r: 0.999, y: -0.052 },
    { r: 1.012, y: -0.036 },
    { r: 1.024, y: -0.018 },
    { r: 1.028, y: 0.0 },
    { r: 1.024, y: 0.018 },
    { r: 1.012, y: 0.036 },
    { r: 0.999, y: 0.052 },
    { r: 0.996, y: 0.068 },
    { r: 0.996, y: 0.376, sharp: true },
    { r: 0.968, y: 0.392 },
  ];
  addLathe(b, shellProfile, segs, SNARE_MATERIALS.shell);

  const collarProfile: LathePoint[] = [
    { r: 1.008, y: 0.372 },
    { r: 1.008, y: 0.396 },
    { r: 0.996, y: 0.406 },
    { r: 0.974, y: 0.402 },
    { r: 0.968, y: 0.391 },
  ];
  addLathe(b, collarProfile, segs, SNARE_MATERIALS.collar);

  const topHoopProfile: LathePoint[] = [
    { r: 1.006, y: 0.348 },
    { r: 1.042, y: 0.348 },
    { r: 1.046, y: 0.368, sharp: true },
    { r: 1.092, y: 0.368, sharp: true },
    { r: 1.094, y: 0.354 },
    { r: 1.098, y: 0.342 },
    { r: 1.114, y: 0.339 },
    { r: 1.126, y: 0.347 },
    { r: 1.128, y: 0.369 },
    { r: 1.124, y: 0.383 },
    { r: 1.112, y: 0.390 },
    { r: 1.048, y: 0.392, sharp: true },
    { r: 1.047, y: 0.468 },
    { r: 1.042, y: 0.481 },
    { r: 1.031, y: 0.488 },
    { r: 1.018, y: 0.487 },
    { r: 1.009, y: 0.478 },
    { r: 1.006, y: 0.464 },
    { r: 1.006, y: 0.348 },
  ];
  addLathe(b, topHoopProfile, segs, SNARE_MATERIALS.chrome);

  const bottomHoopProfile: LathePoint[] = [...topHoopProfile]
    .reverse()
    .map((p) => ({ r: p.r, y: -p.y, sharp: p.sharp }));
  addLathe(b, bottomHoopProfile, segs, SNARE_MATERIALS.chrome);
}

function addImperialLugsAndRods(b: MeshBuilder): void {
  const count = SNARE_DIMENSIONS.lugCount;
  const rodRadius = 1.084;

  for (let i = 0; i < count; i++) {
    const angle = ((i + 0.5) / count) * Math.PI * 2;
    const basis = makeBasis(angle);
    const rx = rodRadius * basis.sinA;
    const rz = rodRadius * basis.cosA;

    addOrientedBox(b, basis, 1.005, 0, 0, 0.022, 0.145, 0.355, SNARE_MATERIALS.rubber);

    addOrientedBox(b, basis, 1.036, 0, 0, 0.068, 0.128, 0.325, SNARE_MATERIALS.chrome);
    addOrientedBox(b, basis, 1.066, 0, 0, 0.056, 0.094, 0.270, SNARE_MATERIALS.chrome);
    addOrientedBox(b, basis, 1.092, 0, 0, 0.044, 0.062, 0.205, SNARE_MATERIALS.chrome);

    addOrientedBox(b, basis, 1.056, 0, 0.168, 0.088, 0.104, 0.036, SNARE_MATERIALS.chrome);
    addOrientedBox(b, basis, 1.056, 0, -0.168, 0.088, 0.104, 0.036, SNARE_MATERIALS.chrome);

    addVerticalCylinder(b, rx, rz, 0.165, 0.228, 0.032, 0.028, 12, SNARE_MATERIALS.chrome, false, true);
    addVerticalCylinder(b, rx, rz, -0.228, -0.165, 0.028, 0.032, 12, SNARE_MATERIALS.chrome, true, false);

    addVerticalCylinder(b, rx, rz, 0.225, 0.392, 0.015, 0.015, 10, SNARE_MATERIALS.chrome, false, false);
    addVerticalCylinder(b, rx, rz, 0.390, 0.402, 0.034, 0.034, 12, SNARE_MATERIALS.washer, true, true);
    addVerticalCylinder(b, rx, rz, 0.402, 0.418, 0.031, 0.029, 12, SNARE_MATERIALS.chrome, false, true);
    addOrientedBox(b, basis, rodRadius, 0, 0.438, 0.038, 0.038, 0.042, SNARE_MATERIALS.chrome);

    addVerticalCylinder(b, rx, rz, -0.392, -0.225, 0.015, 0.015, 10, SNARE_MATERIALS.chrome, false, false);
    addVerticalCylinder(b, rx, rz, -0.402, -0.390, 0.034, 0.034, 12, SNARE_MATERIALS.washer, true, true);
    addVerticalCylinder(b, rx, rz, -0.418, -0.402, 0.029, 0.031, 12, SNARE_MATERIALS.chrome, true, false);
    addOrientedBox(b, basis, rodRadius, 0, -0.438, 0.038, 0.038, 0.042, SNARE_MATERIALS.chrome);
  }
}

function addStrainerBadgeAndUnderside(b: MeshBuilder): void {
  const strainerAngle = (-72 * Math.PI) / 180;
  const strainerBasis = makeBasis(strainerAngle);

  addOrientedBox(b, strainerBasis, 1.008, 0, -0.02, 0.024, 0.175, 0.46, SNARE_MATERIALS.rubber);
  addOrientedBox(b, strainerBasis, 1.044, 0, -0.02, 0.064, 0.152, 0.42, SNARE_MATERIALS.chrome);
  addOrientedBox(b, strainerBasis, 1.084, 0, -0.08, 0.056, 0.108, 0.25, SNARE_MATERIALS.chrome);
  addOrientedBox(b, strainerBasis, 1.132, 0, 0.135, 0.030, 0.042, 0.29, SNARE_MATERIALS.chrome, -0.32);
  addOrientedBox(b, strainerBasis, 1.178, 0, 0.245, 0.046, 0.062, 0.105, SNARE_MATERIALS.rubber, -0.32);

  const [knobX, , knobZ] = radialPoint(strainerBasis, 1.095, 0, 0);
  addVerticalCylinder(b, knobX, knobZ, 0.04, 0.145, 0.042, 0.042, 14, SNARE_MATERIALS.chrome, true, true);
  addVerticalCylinder(b, knobX, knobZ, -0.34, -0.21, 0.028, 0.032, 12, SNARE_MATERIALS.chrome, true, true);

  const buttAngle = (72 * Math.PI) / 180;
  const buttBasis = makeBasis(buttAngle);
  addOrientedBox(b, buttBasis, 1.008, 0, -0.11, 0.022, 0.19, 0.21, SNARE_MATERIALS.rubber);
  addOrientedBox(b, buttBasis, 1.046, 0, -0.11, 0.066, 0.175, 0.185, SNARE_MATERIALS.chrome);
  addOrientedBox(b, buttBasis, 1.084, 0, -0.14, 0.028, 0.145, 0.095, SNARE_MATERIALS.chrome);
  addRadialCylinder(b, buttBasis, 1.082, 1.106, -0.044, -0.14, 0.017, 10, SNARE_MATERIALS.chrome, true);
  addRadialCylinder(b, buttBasis, 1.082, 1.106, 0.044, -0.14, 0.017, 10, SNARE_MATERIALS.chrome, true);

  const frontBasis = makeBasis(0);
  addOrientedBox(b, frontBasis, 1.004, 0, 0.155, 0.014, 0.195, 0.112, SNARE_MATERIALS.brass);
  addOrientedBox(b, frontBasis, 1.010, 0, 0.155, 0.008, 0.155, 0.076, SNARE_MATERIALS.shell);
  addRadialCylinder(b, frontBasis, 0.996, 1.016, 0, -0.145, 0.040, 16, SNARE_MATERIALS.brass, true);
  addRadialCylinder(b, frontBasis, 1.012, 1.019, 0, -0.145, 0.024, 14, SNARE_MATERIALS.rubber, true);

  const bottomCenter = pushVertex(b, 0, -0.390, 0, 0, -1, 0, 0.5, 0.5, SNARE_MATERIALS.rubber);
  const bottomRing = b.vertCount;
  const segs = 48;
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * Math.PI * 2;
    pushVertex(b, 0.972 * Math.sin(a), -0.390, 0.972 * Math.cos(a), 0, -1, 0, 0.5, 0.5, SNARE_MATERIALS.rubber);
  }
  for (let s = 0; s < segs; s++) {
    b.idxs.push(bottomCenter, bottomRing + s, bottomRing + s + 1);
  }

  for (let w = -5; w <= 5; w++) {
    const zOff = w * 0.032;
    const wireBasis = makeBasis(Math.PI * 0.5);
    addOrientedBox(b, wireBasis, 0, zOff, -0.402, 1.84, 0.011, 0.011, SNARE_MATERIALS.wire);
  }
}

function buildBatterHeadMesh(): ProceduralMeshData {
  const b = createBuilder();
  const radialSegs = 64;
  const rings = 18;
  const radius = SNARE_DIMENSIONS.headRadius;
  const y = SNARE_DIMENSIONS.headY;

  const centerIdx = pushVertex(b, 0, y, 0, 0, 1, 0, 0.5, 0.5, SNARE_MATERIALS.head);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    const rad = radius * frac;
    for (let s = 0; s <= radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const x = rad * sinA;
      const z = rad * cosA;
      const u = 0.5 + 0.5 * (x / radius);
      const v = 0.5 + 0.5 * (z / radius);
      pushVertex(b, x, y, z, 0, 1, 0, u, v, SNARE_MATERIALS.head);
    }
  }

  const ringStride = radialSegs + 1;
  for (let s = 0; s < radialSegs; s++) {
    b.idxs.push(centerIdx, 1 + s, 1 + s + 1);
  }

  for (let r = 1; r < rings; r++) {
    const innerStart = 1 + (r - 1) * ringStride;
    const outerStart = 1 + r * ringStride;
    for (let s = 0; s < radialSegs; s++) {
      const i0 = innerStart + s;
      const i1 = innerStart + s + 1;
      const o0 = outerStart + s;
      const o1 = outerStart + s + 1;
      b.idxs.push(i0, o0, o1, i0, o1, i1);
    }
  }

  return finalizeMesh(b);
}

function buildDrumstickMesh(): ProceduralMeshData {
  const b = createBuilder();
  const segs = 28;
  const profile: readonly LathePoint[] = [
    { r: 0.001, y: -0.74 },
    { r: 0.022, y: -0.735 },
    { r: 0.038, y: -0.718 },
    { r: 0.044, y: -0.692 },
    { r: 0.044, y: 0.25 },
    { r: 0.043, y: 0.52 },
    { r: 0.037, y: 0.80 },
    { r: 0.029, y: 1.04 },
    { r: 0.022, y: 1.21 },
    { r: 0.019, y: 1.29 },
    { r: 0.026, y: 1.33 },
    { r: 0.036, y: 1.375 },
    { r: 0.035, y: 1.415 },
    { r: 0.025, y: 1.452 },
    { r: 0.010, y: 1.472 },
    { r: 0.001, y: 1.478 },
  ];

  const base = b.vertCount;
  const ringCount = profile.length;
  const normals: [number, number][] = [];
  for (let i = 0; i < ringCount; i++) {
    const prev = i > 0 ? profile[i - 1]! : profile[i]!;
    const next = i < ringCount - 1 ? profile[i + 1]! : profile[i]!;
    const dr = next.r - prev.r;
    const dy = next.y - prev.y;
    const len = Math.hypot(dr, dy) || 1;
    normals.push([dy / len, -dr / len]);
  }

  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    const a = u * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    for (let j = 0; j < ringCount; j++) {
      const p = profile[j]!;
      const [nr, nz] = normals[j]!;
      const v = (p.y + 0.74) / (1.478 + 0.74);
      pushVertex(
        b,
        p.r * cosA,
        p.r * sinA,
        p.y,
        nr * cosA,
        nr * sinA,
        nz,
        u,
        v,
        SNARE_MATERIALS.wood,
      );
    }
  }

  for (let s = 0; s < segs; s++) {
    for (let j = 0; j < ringCount - 1; j++) {
      const i00 = base + s * ringCount + j;
      const i10 = base + (s + 1) * ringCount + j;
      const i11 = base + (s + 1) * ringCount + (j + 1);
      const i01 = base + s * ringCount + (j + 1);
      b.idxs.push(i00, i10, i11, i00, i11, i01);
    }
  }

  return finalizeMesh(b);
}

function buildShadowQuad(): ProceduralMeshData {
  const b = createBuilder();
  const y = -0.505;
  const s = 1.95;
  const i0 = pushVertex(b, -s, y, -s, 0, 1, 0, 0, 0, 0);
  const i1 = pushVertex(b, s, y, -s, 0, 1, 0, 1, 0, 0);
  const i2 = pushVertex(b, s, y, s, 0, 1, 0, 1, 1, 0);
  const i3 = pushVertex(b, -s, y, s, 0, 1, 0, 0, 1, 0);
  b.idxs.push(i0, i3, i2, i0, i2, i1);
  return finalizeMesh(b);
}

export function buildSnareSceneGeometries(): SnareSceneGeometries {
  const body = createBuilder();
  addShellAndHoops(body);
  addImperialLugsAndRods(body);
  addStrainerBadgeAndUnderside(body);

  return {
    body: finalizeMesh(body),
    head: buildBatterHeadMesh(),
    stick: buildDrumstickMesh(),
    shadow: buildShadowQuad(),
  };
}
