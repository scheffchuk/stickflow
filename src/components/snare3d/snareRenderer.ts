import { draw, frame, geometry, init, surface, uniforms, type Geometry, type Gpu } from "vgpu";
import { composeMatrix, orbitRig, perspective, rigPose, viewMatrices } from "vgpu/scene";
import snareShader from "./snare.wgsl";
import {
  advanceSnareAnimation,
  createSnareAnimationState,
  evaluateSnarePose,
  triggerSnareHit,
} from "./snareAnimation";
import {
  buildSnareSceneGeometries,
  SNARE_CAMERA,
  SNARE_DIMENSIONS,
  type ProceduralMeshData,
} from "./snareGeometry";

export interface Snare3DRendererHandle {
  triggerHit: (hand: "L" | "R", intensity?: number) => void;
  setTheme: (isDark: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  dispose: () => void;
}

export interface CreateSnare3DRendererOptions {
  canvas: HTMLCanvasElement;
  isDark: boolean;
  reducedMotion: boolean;
  onReady?: () => void;
  onUnavailable?: () => void;
}

function uploadProceduralMesh(gpu: Gpu, mesh: ProceduralMeshData, label: string): Geometry {
  return geometry(gpu, {
    label,
    buffers: [
      {
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
          matId: "float32",
        },
        data: mesh.vertices,
      },
    ],
    indices: mesh.indices,
  });
}

export function createSnare3DRenderer(
  opts: CreateSnare3DRendererOptions,
): Snare3DRendererHandle {
  const animState = createSnareAnimationState();
  let isDark = opts.isDark;
  let reducedMotion = opts.reducedMotion;
  let disposed = false;
  let ready = false;
  let rafId: number | null = null;
  let lastTickMs = 0;

  let gpu: Gpu | undefined;
  let cleanupFns: (() => void)[] = [];
  let renderOneFrame: (() => void) | undefined;

  const scheduleFrame = () => {
    if (disposed || !ready || rafId !== null) return;
    lastTickMs = performance.now();
    rafId = window.requestAnimationFrame(tick);
  };

  const tick = (nowMs: number) => {
    rafId = null;
    if (disposed || !ready || !renderOneFrame) return;
    const dtSec = Math.max(0, Math.min(0.05, (nowMs - lastTickMs) / 1000));
    lastTickMs = nowMs;
    advanceSnareAnimation(animState, dtSec);
    renderOneFrame();
    if (
      animState.leftHitAge < 0.72 ||
      animState.rightHitAge < 0.72 ||
      animState.shellRecoilAge < 0.72
    ) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  void (async () => {
    if (typeof navigator === "undefined" || !navigator.gpu) {
      if (!disposed) opts.onUnavailable?.();
      return;
    }

    try {
      const acquired = await init();
      if (disposed) {
        acquired.dispose();
        return;
      }
      gpu = acquired;

      const canvasSurface = surface(acquired, opts.canvas, {
        label: "snare-3d-surface",
        depth: true,
        msaa: true,
        alphaMode: "premultiplied",
        clearColor: [0, 0, 0, 0],
        dpr: [1, 2],
      });
      cleanupFns.push(() => canvasSurface.dispose());

      const meshes = buildSnareSceneGeometries();
      const bodyGeo = uploadProceduralMesh(acquired, meshes.body, "snare-body");
      const headGeo = uploadProceduralMesh(acquired, meshes.head, "snare-head");
      const stickGeo = uploadProceduralMesh(acquired, meshes.stick, "snare-stick");
      const shadowGeo = uploadProceduralMesh(acquired, meshes.shadow, "snare-shadow");
      cleanupFns.push(() => {
        bodyGeo.destroy();
        headGeo.destroy();
        stickGeo.destroy();
        shadowGeo.destroy();
      });

      const rig = orbitRig({
        target: SNARE_CAMERA.target,
        yaw: SNARE_CAMERA.yaw,
        pitch: SNARE_CAMERA.pitch,
        distance: SNARE_CAMERA.distance,
      });
      const camPose = {
        position: new Float32Array(3),
        quaternion: new Float32Array(4),
      };
      rigPose(rig, camPose);
      const projection = new Float32Array(16);
      const camMats = {
        view: new Float32Array(16),
        viewProjection: new Float32Array(16),
      };

      const updateCameraAspect = (width: number, height: number) => {
        const aspect = Math.max(0.5, width / Math.max(1, height));
        perspective({ fov: SNARE_CAMERA.fov, near: 0.1, far: 40 }, aspect, projection);
        viewMatrices(camPose, projection, camMats);
      };
      updateCameraAspect(canvasSurface.size[0], canvasSurface.size[1]);

      const cameraU = uniforms(acquired, {
        viewProjection: camMats.viewProjection,
        cameraPos: [
          camPose.position[0] ?? 0,
          camPose.position[1] ?? 2,
          camPose.position[2] ?? 4,
          1,
        ],
        themeParams: [isDark ? 1 : 0, 0, 0, 0],
      });
      const hitsU = uniforms(acquired, {
        leftParams: [SNARE_DIMENSIONS.leftStrikeX, SNARE_DIMENSIONS.leftStrikeZ, 10, 0],
        rightParams: [SNARE_DIMENSIONS.rightStrikeX, SNARE_DIMENSIONS.rightStrikeZ, 10, 0],
        leftAccent: isDark ? [0.04, 0.48, 0.92, 1] : [0.015, 0.34, 0.78, 1],
        rightAccent: isDark ? [0.0, 0.66, 0.28, 1] : [0.0, 0.44, 0.18, 1],
      });

      const identityMat = composeMatrix({}, new Float32Array(16));

      const shadowDraw = draw(acquired, {
        label: "snare-shadow-draw",
        shader: snareShader,
        entry: { vertex: "vs_shadow", fragment: "fs_shadow" },
        geometry: shadowGeo,
        cull: "none",
        blend: "premultiplied",
        depth: { write: false, compare: "less-equal" },
        set: { camera: cameraU, object: { model: identityMat } },
      });
      const bodyDraw = draw(acquired, {
        label: "snare-body-draw",
        shader: snareShader,
        entry: { vertex: "vs_solid", fragment: "fs_solid" },
        geometry: bodyGeo,
        cull: "back",
        set: { camera: cameraU, object: { model: identityMat } },
      });
      const headDraw = draw(acquired, {
        label: "snare-head-draw",
        shader: snareShader,
        entry: { vertex: "vs_head", fragment: "fs_head" },
        geometry: headGeo,
        cull: "back",
        set: { camera: cameraU, object: { model: identityMat }, hits: hitsU },
      });
      const leftStickDraw = draw(acquired, {
        label: "snare-left-stick-draw",
        shader: snareShader,
        entry: { vertex: "vs_solid", fragment: "fs_solid" },
        geometry: stickGeo,
        cull: "back",
        set: { camera: cameraU, object: { model: identityMat } },
      });
      const rightStickDraw = draw(acquired, {
        label: "snare-right-stick-draw",
        shader: snareShader,
        entry: { vertex: "vs_solid", fragment: "fs_solid" },
        geometry: stickGeo,
        cull: "back",
        set: { camera: cameraU, object: { model: identityMat } },
      });
      cleanupFns.push(() => {
        shadowDraw.dispose();
        bodyDraw.dispose();
        headDraw.dispose();
        leftStickDraw.dispose();
        rightStickDraw.dispose();
      });

      await Promise.all([
        shadowDraw.compile(canvasSurface),
        bodyDraw.compile(canvasSurface),
        headDraw.compile(canvasSurface),
        leftStickDraw.compile(canvasSurface),
        rightStickDraw.compile(canvasSurface),
      ]);

      if (disposed) {
        for (const fn of cleanupFns) fn();
        cleanupFns = [];
        acquired.dispose();
        return;
      }

      const scratch = {
        drumMatrix: new Float32Array(16),
        leftStickMatrix: new Float32Array(16),
        rightStickMatrix: new Float32Array(16),
      };

      renderOneFrame = () => {
        if (disposed || acquired.disposed || canvasSurface.disposed) return;
        const framePose = evaluateSnarePose(animState, reducedMotion, scratch);

        cameraU.set({
          viewProjection: camMats.viewProjection,
          themeParams: [isDark ? 1 : 0, 0, 0, 0],
        });
        hitsU.set({
          leftParams: [
            SNARE_DIMENSIONS.leftStrikeX,
            SNARE_DIMENSIONS.leftStrikeZ,
            framePose.leftHitAge,
            framePose.leftEnergy,
          ],
          rightParams: [
            SNARE_DIMENSIONS.rightStrikeX,
            SNARE_DIMENSIONS.rightStrikeZ,
            framePose.rightHitAge,
            framePose.rightEnergy,
          ],
          leftAccent: isDark ? [0.04, 0.48, 0.92, 1] : [0.015, 0.34, 0.78, 1],
          rightAccent: isDark ? [0.0, 0.66, 0.28, 1] : [0.0, 0.44, 0.18, 1],
        });
        bodyDraw.set({ object: { model: framePose.drumMatrix } });
        headDraw.set({ object: { model: framePose.drumMatrix } });
        leftStickDraw.set({ object: { model: framePose.leftStickMatrix } });
        rightStickDraw.set({ object: { model: framePose.rightStickMatrix } });

        frame(acquired, (f) => {
          f.pass({ target: canvasSurface, clear: [0, 0, 0, 0], clearDepth: 1 }, (pass) => {
            pass.draw(shadowDraw);
            pass.draw(bodyDraw);
            pass.draw(headDraw);
            pass.draw(leftStickDraw);
            pass.draw(rightStickDraw);
          });
        });
      };

      const unsubResize = canvasSurface.onResize(({ width, height }) => {
        updateCameraAspect(width, height);
        if (ready && !disposed) {
          scheduleFrame();
        }
      });
      cleanupFns.push(unsubResize);

      const ro =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(() => {
              if (ready && !disposed) {
                const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
                const nextW = Math.max(1, Math.round(opts.canvas.clientWidth * dpr));
                const nextH = Math.max(1, Math.round(opts.canvas.clientHeight * dpr));
                if (nextW !== canvasSurface.size[0] || nextH !== canvasSurface.size[1]) {
                  updateCameraAspect(nextW, nextH);
                }
                scheduleFrame();
              }
            })
          : null;
      if (ro) {
        ro.observe(opts.canvas);
        cleanupFns.push(() => ro.disconnect());
      }

      void acquired.lost.then(() => {
        if (!disposed) {
          ready = false;
          opts.onUnavailable?.();
        }
      });

      ready = true;
      renderOneFrame();
      opts.onReady?.();
    } catch {
      if (!disposed) {
        opts.onUnavailable?.();
      }
    }
  })();

  return {
    triggerHit(hand, intensity = 1) {
      triggerSnareHit(animState, hand, intensity);
      if (ready && !disposed) {
        renderOneFrame?.();
        scheduleFrame();
      }
    },
    setTheme(nextDark) {
      if (isDark === nextDark) return;
      isDark = nextDark;
      if (ready && !disposed) {
        scheduleFrame();
      }
    },
    setReducedMotion(nextReduced) {
      if (reducedMotion === nextReduced) return;
      reducedMotion = nextReduced;
      if (ready && !disposed) {
        scheduleFrame();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ready = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      renderOneFrame = undefined;
      for (const fn of cleanupFns) {
        try {
          fn();
        } catch {
          // ignore teardown errors on lost device
        }
      }
      cleanupFns = [];
      gpu?.dispose();
      gpu = undefined;
    },
  };
}
