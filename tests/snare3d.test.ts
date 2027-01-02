import { resolve } from "node:path";
import { prepareShader } from "@vgpu/wgsl/prepare";
import { resolveShader } from "@vgpu/wgsl/runtime";
import { draw, frame, geometry, init, target, uniforms } from "vgpu/mock";
import { composeMatrix, orbitRig, perspective, rigPose, viewMatrices } from "vgpu/scene";
import { describe, expect, it } from "vitest";
import {
  advanceSnareAnimation,
  createSnareAnimationState,
  evaluateSnarePose,
  evaluateStickStrikeCurve,
  triggerSnareHit,
} from "@/components/snare3d/snareAnimation";
import {
  buildSnareSceneGeometries,
  SNARE_CAMERA,
  SNARE_DIMENSIONS,
  SNARE_MATERIALS,
  type ProceduralMeshData,
} from "@/components/snare3d/snareGeometry";

function assertValidMesh(mesh: ProceduralMeshData): void {
  expect(mesh.vertexCount).toBeGreaterThan(0);
  expect(mesh.indexCount).toBeGreaterThan(0);
  expect(mesh.indexCount % 3).toBe(0);
  expect(mesh.vertices.length).toBe(mesh.vertexCount * 9);
  expect(mesh.indices.length).toBe(mesh.indexCount);

  for (let i = 0; i < mesh.indices.length; i++) {
    const idx = mesh.indices[i]!;
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(mesh.vertexCount);
  }

  for (let v = 0; v < mesh.vertexCount; v++) {
    const base = v * 9;
    const nx = mesh.vertices[base + 3]!;
    const ny = mesh.vertices[base + 4]!;
    const nz = mesh.vertices[base + 5]!;
    const normLen = Math.hypot(nx, ny, nz);
    expect(Number.isFinite(normLen)).toBe(true);
    expect(normLen).toBeGreaterThan(0.95);
    expect(normLen).toBeLessThan(1.05);

    const matId = mesh.vertices[base + 8]!;
    expect(matId).toBeGreaterThanOrEqual(0);
    expect(matId).toBeLessThanOrEqual(SNARE_MATERIALS.wire);
  }
}

describe("3D Snare geometry & physics", () => {
  it("builds watertight, unit-normal procedural meshes for body, head, stick, and shadow", () => {
    const meshes = buildSnareSceneGeometries();
    assertValidMesh(meshes.body);
    assertValidMesh(meshes.head);
    assertValidMesh(meshes.stick);
    assertValidMesh(meshes.shadow);
    expect(meshes.body.vertexCount).toBeGreaterThan(5000);
    expect(meshes.head.vertexCount).toBeGreaterThan(500);
  });

  it("animates stick strike peak, rebound, and settles cleanly to idle", () => {
    const anim = createSnareAnimationState();
    const scratch = {
      drumMatrix: new Float32Array(16),
      leftStickMatrix: new Float32Array(16),
      rightStickMatrix: new Float32Array(16),
    };

    const idlePose = evaluateSnarePose(anim, false, scratch);
    expect(idlePose.isActive).toBe(false);
    expect(idlePose.leftStrike).toBe(0);
    expect(idlePose.rightStrike).toBe(0);

    triggerSnareHit(anim, "L", 1.0);
    advanceSnareAnimation(anim, 0.022);
    const peakPose = evaluateSnarePose(anim, false, scratch);
    expect(peakPose.isActive).toBe(true);
    expect(peakPose.leftStrike).toBeGreaterThan(0.9);
    expect(peakPose.rightStrike).toBe(0);

    expect(evaluateStickStrikeCurve(0.022, 1)).toBeCloseTo(1, 2);
    expect(evaluateStickStrikeCurve(0.5, 1)).toBe(0);

    for (let i = 0; i < 12; i++) {
      advanceSnareAnimation(anim, 0.08);
    }
    const settledPose = evaluateSnarePose(anim, false, scratch);
    expect(settledPose.isActive).toBe(false);
    expect(settledPose.leftEnergy).toBe(0);
  });

  it("keeps the snare drum and both full drumsticks inside the camera frustum across idle and strike poses", () => {
    const meshes = buildSnareSceneGeometries();
    const rig = orbitRig({
      target: SNARE_CAMERA.target,
      yaw: SNARE_CAMERA.yaw,
      pitch: SNARE_CAMERA.pitch,
      distance: SNARE_CAMERA.distance,
    });
    const camPose = { position: new Float32Array(3), quaternion: new Float32Array(4) };
    rigPose(rig, camPose);
    const proj = perspective(
      { fov: SNARE_CAMERA.fov, near: 0.1, far: 40 },
      SNARE_CAMERA.aspectRatio,
      new Float32Array(16),
    );
    const mats = { view: new Float32Array(16), viewProjection: new Float32Array(16) };
    viewMatrices(camPose, proj, mats);

    const assertInFrustum = (mesh: ProceduralMeshData, model: Float32Array) => {
      for (let i = 0; i < mesh.vertexCount; i++) {
        const b = i * 9;
        const x = mesh.vertices[b]!;
        const y = mesh.vertices[b + 1]!;
        const z = mesh.vertices[b + 2]!;
        const wx = model[0]! * x + model[4]! * y + model[8]! * z + model[12]!;
        const wy = model[1]! * x + model[5]! * y + model[9]! * z + model[13]!;
        const wz = model[2]! * x + model[6]! * y + model[10]! * z + model[14]!;
        const cx = mats.viewProjection[0]! * wx + mats.viewProjection[4]! * wy + mats.viewProjection[8]! * wz + mats.viewProjection[12]!;
        const cy = mats.viewProjection[1]! * wx + mats.viewProjection[5]! * wy + mats.viewProjection[9]! * wz + mats.viewProjection[13]!;
        const cw = mats.viewProjection[3]! * wx + mats.viewProjection[7]! * wy + mats.viewProjection[11]! * wz + mats.viewProjection[15]!;
        expect(cw).toBeGreaterThan(0);
        expect(Math.abs(cx / cw)).toBeLessThan(0.95);
        expect(Math.abs(cy / cw)).toBeLessThan(0.95);
      }
    };

    const anim = createSnareAnimationState();
    const scratch = {
      drumMatrix: new Float32Array(16),
      leftStickMatrix: new Float32Array(16),
      rightStickMatrix: new Float32Array(16),
    };

    const idle = evaluateSnarePose(anim, false, scratch);
    assertInFrustum(meshes.body, idle.drumMatrix);
    assertInFrustum(meshes.head, idle.drumMatrix);
    assertInFrustum(meshes.stick, idle.leftStickMatrix);
    assertInFrustum(meshes.stick, idle.rightStickMatrix);

    triggerSnareHit(anim, "L", 1.25);
    triggerSnareHit(anim, "R", 1.25);
    advanceSnareAnimation(anim, 0.022);
    const peak = evaluateSnarePose(anim, false, scratch);
    assertInFrustum(meshes.body, peak.drumMatrix);
    assertInFrustum(meshes.stick, peak.leftStickMatrix);
    assertInFrustum(meshes.stick, peak.rightStickMatrix);
  });

  it("compiles and executes the snare WGSL render pass on vgpu/mock", async () => {
    const resolved = await resolveShader({
      entry: resolve(process.cwd(), "src/components/snare3d/snare.wgsl"),
    });
    const shaderSource = prepareShader(resolved.wgsl);

    const gpu = await init();
    try {
      const colorTarget = target(gpu, { size: [128, 72], depth: true });
      const meshes = buildSnareSceneGeometries();
      const bodyGeo = geometry(gpu, {
        buffers: [
          {
            attributes: {
              position: "float32x3",
              normal: "float32x3",
              uv: "float32x2",
              matId: "float32",
            },
            data: meshes.body.vertices,
          },
        ],
        indices: meshes.body.indices,
      });
      const headGeo = geometry(gpu, {
        buffers: [
          {
            attributes: {
              position: "float32x3",
              normal: "float32x3",
              uv: "float32x2",
              matId: "float32",
            },
            data: meshes.head.vertices,
          },
        ],
        indices: meshes.head.indices,
      });

      const rig = orbitRig({
        target: SNARE_CAMERA.target,
        yaw: SNARE_CAMERA.yaw,
        pitch: SNARE_CAMERA.pitch,
        distance: SNARE_CAMERA.distance,
      });
      const pose = { position: new Float32Array(3), quaternion: new Float32Array(4) };
      rigPose(rig, pose);
      const proj = perspective({ fov: SNARE_CAMERA.fov, near: 0.1, far: 40 }, 128 / 72, new Float32Array(16));
      const mats = { view: new Float32Array(16), viewProjection: new Float32Array(16) };
      viewMatrices(pose, proj, mats);

      const cameraU = uniforms(gpu, {
        viewProjection: mats.viewProjection,
        cameraPos: [pose.position[0] ?? 0, pose.position[1] ?? 2, pose.position[2] ?? 4, 1],
        themeParams: [0, 0, 0, 0],
      });
      const hitsU = uniforms(gpu, {
        leftParams: [SNARE_DIMENSIONS.leftStrikeX, SNARE_DIMENSIONS.leftStrikeZ, 0.02, 1],
        rightParams: [SNARE_DIMENSIONS.rightStrikeX, SNARE_DIMENSIONS.rightStrikeZ, 10, 0],
        leftAccent: [0.02, 0.34, 0.78, 1],
        rightAccent: [0.0, 0.44, 0.18, 1],
      });
      const model = composeMatrix({}, new Float32Array(16));

      const bodyDraw = draw(gpu, {
        shader: shaderSource,
        entry: { vertex: "vs_solid", fragment: "fs_solid" },
        geometry: bodyGeo,
        cull: "back",
        set: { camera: cameraU, object: { model } },
      });
      const headDraw = draw(gpu, {
        shader: shaderSource,
        entry: { vertex: "vs_head", fragment: "fs_head" },
        geometry: headGeo,
        cull: "back",
        set: { camera: cameraU, object: { model }, hits: hitsU },
      });

      frame(gpu, (f) => {
        f.pass({ target: colorTarget, clear: [0, 0, 0, 0], clearDepth: 1 }, (p) => {
          p.draw(bodyDraw);
          p.draw(headDraw);
        });
      });

      const pixels = await colorTarget.color.read({ mipLevel: 0, region: "all" });
      expect(pixels.byteLength).toBe(128 * 72 * 4);
    } finally {
      gpu.dispose();
    }
  });
});
