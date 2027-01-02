import {
  acesTonemap,
  evalStudioPbr,
  evalWoodGrain,
  glyphL,
  glyphR,
  linearToSrgb,
  valueNoise2,
} from "./snareLighting.wgsl";

struct CameraUniform {
  viewProjection: mat4x4f,
  cameraPos: vec4f,
  themeParams: vec4f,
}

struct ObjectUniform {
  model: mat4x4f,
}

struct HitUniform {
  leftParams: vec4f,
  rightParams: vec4f,
  leftAccent: vec4f,
  rightAccent: vec4f,
}

@group(0) @binding(0) var<uniform> camera: CameraUniform;
@group(0) @binding(1) var<uniform> object: ObjectUniform;
@group(0) @binding(2) var<uniform> hits: HitUniform;

struct VertexIn {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) matId: f32,
}

struct SolidOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNormal: vec3f,
  @location(2) localPos: vec3f,
  @location(3) uv: vec2f,
  @location(4) matId: f32,
}

@vertex fn vs_solid(in: VertexIn) -> SolidOut {
  let worldPos4 = object.model * vec4f(in.position, 1.0);
  var out: SolidOut;
  out.clipPos = camera.viewProjection * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = normalize((object.model * vec4f(in.normal, 0.0)).xyz);
  out.localPos = in.position;
  out.uv = in.uv;
  out.matId = in.matId;
  return out;
}

@fragment fn fs_solid(in: SolidOut) -> @location(0) vec4f {
  let n = normalize(in.worldNormal);
  let v = normalize(camera.cameraPos.xyz - in.worldPos);
  let isDark = camera.themeParams.x;
  let m = u32(round(in.matId));

  var albedo = vec3f(0.06, 0.065, 0.078);
  var metallic = 0.92;
  var roughness = 0.16;
  var ao = 1.0;

  if (m == 0u) {
    let fineAniso = valueNoise2(vec2f(in.uv.x * 160.0, in.localPos.y * 28.0)) - 0.5;
    let beadBand = smoothstep(0.065, 0.0, abs(in.localPos.y));
    albedo = mix(vec3f(0.052, 0.058, 0.074), vec3f(0.085, 0.078, 0.068), beadBand * 0.45);
    metallic = 0.94;
    roughness = clamp(0.145 + fineAniso * 0.025, 0.08, 0.25);
    let hoopShadowTop = smoothstep(0.24, 0.385, in.localPos.y);
    let hoopShadowBot = smoothstep(-0.24, -0.385, in.localPos.y);
    ao = 1.0 - max(hoopShadowTop, hoopShadowBot) * 0.46;
  } else if (m == 1u) {
    albedo = vec3f(0.90, 0.92, 0.95);
    metallic = 1.0;
    roughness = 0.075;
    let underFlange = smoothstep(0.39, 0.33, in.localPos.y) * smoothstep(0.31, 0.35, in.localPos.y);
    ao = 1.0 - underFlange * 0.22;
  } else if (m == 2u) {
    albedo = vec3f(0.038, 0.040, 0.046);
    metallic = 0.05;
    roughness = 0.78;
    ao = 0.85;
  } else if (m == 3u) {
    let brushed = valueNoise2(vec2f(in.localPos.x * 120.0, in.localPos.y * 24.0)) * 0.08;
    albedo = vec3f(0.84, 0.65, 0.26) - vec3f(brushed);
    metallic = 0.96;
    roughness = 0.20;
    ao = 0.96;
  } else if (m == 4u) {
    albedo = vec3f(0.74, 0.77, 0.81);
    metallic = 0.88;
    roughness = 0.32;
    ao = 0.82;
  } else if (m == 6u) {
    albedo = evalWoodGrain(in.uv, in.localPos);
    metallic = 0.0;
    roughness = 0.34;
    let tipFade = smoothstep(-0.74, 0.2, in.localPos.z);
    ao = mix(0.84, 1.0, tipFade);
  } else if (m == 7u) {
    albedo = vec3f(0.14, 0.15, 0.17);
    metallic = 0.0;
    roughness = 0.55;
    ao = 0.88;
  } else if (m == 8u) {
    albedo = vec3f(0.78, 0.80, 0.84);
    metallic = 0.95;
    roughness = 0.22;
    ao = 0.65;
  }

  let lit = evalStudioPbr(n, v, albedo, metallic, roughness, ao, isDark);
  let mapped = linearToSrgb(acesTonemap(lit * 1.05));
  return vec4f(mapped, 1.0);
}

fn evalHeadDisplacement(xz: vec2f, center: vec2f, age: f32, energy: f32) -> f32 {
  if (energy <= 0.001 || age < 0.0 || age > 0.65) {
    return 0.0;
  }
  let dist = length(xz - center);
  let indent = -0.028 * energy * exp(-age * 24.0) * exp(-dist * dist * 16.0);
  let waveRadius = age * 3.1;
  let ring = exp(-pow((dist - waveRadius) * 6.5, 2.0)) * sin((dist - waveRadius) * 26.0);
  let ripple = 0.0085 * energy * exp(-age * 7.5) * ring;
  let edgeDamp = smoothstep(0.97, 0.72, length(xz));
  return (indent + ripple) * edgeDamp;
}

@vertex fn vs_head(in: VertexIn) -> SolidOut {
  let xz = in.position.xz;
  let dL = evalHeadDisplacement(xz, hits.leftParams.xy, hits.leftParams.z, hits.leftParams.w);
  let dR = evalHeadDisplacement(xz, hits.rightParams.xy, hits.rightParams.z, hits.rightParams.w);
  let disp = dL + dR;

  let eps = 0.02;
  let dx = (evalHeadDisplacement(xz + vec2f(eps, 0.0), hits.leftParams.xy, hits.leftParams.z, hits.leftParams.w)
    + evalHeadDisplacement(xz + vec2f(eps, 0.0), hits.rightParams.xy, hits.rightParams.z, hits.rightParams.w)
    - disp) / eps;
  let dz = (evalHeadDisplacement(xz + vec2f(0.0, eps), hits.leftParams.xy, hits.leftParams.z, hits.leftParams.w)
    + evalHeadDisplacement(xz + vec2f(0.0, eps), hits.rightParams.xy, hits.rightParams.z, hits.rightParams.w)
    - disp) / eps;

  let displaced = vec3f(in.position.x, in.position.y + disp, in.position.z);
  let localNormal = normalize(vec3f(-dx, 1.0, -dz));
  let worldPos4 = object.model * vec4f(displaced, 1.0);

  var out: SolidOut;
  out.clipPos = camera.viewProjection * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = normalize((object.model * vec4f(localNormal, 0.0)).xyz);
  out.localPos = displaced;
  out.uv = in.uv;
  out.matId = in.matId;
  return out;
}

@fragment fn fs_head(in: SolidOut) -> @location(0) vec4f {
  let isDark = camera.themeParams.x;
  let xz = in.localPos.xz;
  let rNorm = length(xz) / 0.972;

  let grain1 = valueNoise2(xz * 82.0);
  let grain2 = valueNoise2(xz * 210.0 + vec2f(17.3, 9.1));
  let grain = grain1 * 0.55 + grain2 * 0.45;
  let bumpX = (valueNoise2(xz * 145.0 + vec2f(0.7, 0.0)) - grain1) * 0.06;
  let bumpZ = (valueNoise2(xz * 145.0 + vec2f(0.0, 0.7)) - grain1) * 0.06;
  let n = normalize(in.worldNormal + vec3f(bumpX, 0.0, bumpZ));
  let v = normalize(camera.cameraPos.xyz - in.worldPos);

  let coatedBase = mix(vec3f(0.62, 0.605, 0.575), vec3f(0.54, 0.53, 0.505), isDark);
  var albedo = coatedBase * (0.94 + grain * 0.11);

  let playWearL = exp(-dot(xz - hits.leftParams.xy, xz - hits.leftParams.xy) * 10.5);
  let playWearR = exp(-dot(xz - hits.rightParams.xy, xz - hits.rightParams.xy) * 10.5);
  albedo *= 1.0 - (playWearL + playWearR) * 0.045;

  let innerRing = smoothstep(0.013, 0.002, abs(rNorm - 0.89)) * 0.22;
  albedo = mix(albedo, vec3f(0.32, 0.34, 0.38), innerRing);

  let dashPattern = step(0.42, fract(xz.y * 8.5));
  let centerLine = smoothstep(0.012, 0.003, abs(xz.x)) * smoothstep(0.92, 0.80, rNorm) * dashPattern * 0.34;
  albedo = mix(albedo, vec3f(0.26, 0.30, 0.36), centerLine);

  let distL = length(xz - hits.leftParams.xy);
  let distR = length(xz - hits.rightParams.xy);
  let ageL = hits.leftParams.z;
  let energyL = hits.leftParams.w;
  let ageR = hits.rightParams.z;
  let energyR = hits.rightParams.w;

  let glowL = select(0.0, energyL * exp(-ageL * 7.0) * exp(-distL * distL * 4.8), ageL < 0.65);
  let ringRadL = 0.07 + ageL * 2.25;
  let ringL = select(0.0, energyL * exp(-ageL * 5.8) * exp(-pow((distL - ringRadL) * 13.5, 2.0)), ageL < 0.65);

  let glowR = select(0.0, energyR * exp(-ageR * 7.0) * exp(-distR * distR * 4.8), ageR < 0.65);
  let ringRadR = 0.07 + ageR * 2.25;
  let ringR = select(0.0, energyR * exp(-ageR * 5.8) * exp(-pow((distR - ringRadR) * 13.5, 2.0)), ageR < 0.65);

  let lCol = hits.leftAccent.rgb;
  let rCol = hits.rightAccent.rgb;

  let hitTintL = clamp(glowL * 0.52 + ringL * 0.82, 0.0, 0.92);
  let hitTintR = clamp(glowR * 0.52 + ringR * 0.82, 0.0, 0.92);
  let insideHead = smoothstep(0.985, 0.87, rNorm);
  albedo = mix(albedo, lCol, hitTintL * insideHead);
  albedo = mix(albedo, rCol, hitTintR * insideHead);

  let glyphCenterL = vec2f(-0.40, 0.44);
  let glyphCenterR = vec2f(0.40, 0.44);
  let dGlyphL = glyphL((xz - glyphCenterL) * 0.84);
  let dGlyphR = glyphR((xz - glyphCenterR) * 0.84);
  let maskL = 1.0 - smoothstep(0.013, 0.021, dGlyphL);
  let maskR = 1.0 - smoothstep(0.013, 0.021, dGlyphR);

  let labelNeutral = vec3f(0.18, 0.22, 0.28);
  let labelLCol = mix(labelNeutral, lCol * 0.85, clamp(glowL * 2.6 + 0.25, 0.0, 1.0));
  let labelRCol = mix(labelNeutral, rCol * 0.85, clamp(glowR * 2.6 + 0.25, 0.0, 1.0));
  albedo = mix(albedo, labelLCol, maskL * 0.88);
  albedo = mix(albedo, labelRCol, maskR * 0.88);

  let stickShadowL = exp(-dot(xz - (hits.leftParams.xy + vec2f(-0.08, 0.09)), xz - (hits.leftParams.xy + vec2f(-0.08, 0.09))) * mix(5.5, 16.0, clamp(glowL * 1.4, 0.0, 1.0))) * mix(0.10, 0.24, clamp(glowL * 1.4, 0.0, 1.0));
  let stickShadowR = exp(-dot(xz - (hits.rightParams.xy + vec2f(0.08, 0.09)), xz - (hits.rightParams.xy + vec2f(0.08, 0.09))) * mix(5.5, 16.0, clamp(glowR * 1.4, 0.0, 1.0))) * mix(0.10, 0.24, clamp(glowR * 1.4, 0.0, 1.0));

  let rimAo = (1.0 - smoothstep(0.72, 1.0, rNorm) * 0.42) * (1.0 - stickShadowL - stickShadowR);
  let roughness = clamp(0.78 + (grain - 0.5) * 0.16, 0.58, 0.92);
  var lit = evalStudioPbr(n, v, albedo, 0.0, roughness, rimAo, isDark);

  let emissive = lCol * (glowL * 0.22 + ringL * 0.55) + rCol * (glowR * 0.22 + ringR * 0.55);
  lit += emissive * insideHead;

  let mapped = linearToSrgb(acesTonemap(lit * 0.96));
  return vec4f(mapped, 1.0);
}

struct ShadowOut {
  @builtin(position) clipPos: vec4f,
  @location(0) uv: vec2f,
}

@vertex fn vs_shadow(in: VertexIn) -> ShadowOut {
  let worldPos4 = object.model * vec4f(in.position, 1.0);
  var out: ShadowOut;
  out.clipPos = camera.viewProjection * worldPos4;
  out.uv = in.uv;
  return out;
}

@fragment fn fs_shadow(in: ShadowOut) -> @location(0) vec4f {
  let isDark = camera.themeParams.x;
  let p = (in.uv - vec2f(0.5)) * 2.0;
  let r = length(p * vec2f(1.0, 1.08));
  let edgeFade = smoothstep(0.98, 0.42, r);
  let core = exp(-r * r * 6.8);
  let soft = exp(-r * r * 2.6);
  let alpha = clamp((core * 0.36 + soft * 0.18) * edgeFade * mix(0.95, 1.30, isDark), 0.0, 0.65);
  let shadowCol = mix(vec3f(0.06, 0.08, 0.13), vec3f(0.0, 0.0, 0.02), isDark);
  return vec4f(shadowCol * alpha, alpha);
}
