export const PI: f32 = 3.14159265359;

export fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

export fn valueNoise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

export fn acesTonemap(x: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

export fn linearToSrgb(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.2));
}

export fn fresnelSchlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

export fn distributionGGX(nDotH: f32, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let denom = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

export fn geometrySchlickGGX(nDotX: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) * 0.125;
  return nDotX / max(nDotX * (1.0 - k) + k, 0.0001);
}

export fn geometrySmith(nDotV: f32, nDotL: f32, roughness: f32) -> f32 {
  return geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
}

export fn sampleStudioEnv(dir: vec3f, roughness: f32, isDark: f32) -> vec3f {
  let d = normalize(dir);
  let y = d.y;

  let floorCol = mix(vec3f(0.09, 0.10, 0.12), vec3f(0.03, 0.035, 0.045), isDark);
  let horizonDark = mix(vec3f(0.14, 0.16, 0.20), vec3f(0.06, 0.07, 0.09), isDark);
  let midSky = mix(vec3f(0.46, 0.49, 0.54), vec3f(0.24, 0.26, 0.31), isDark);
  let zenithCol = mix(vec3f(0.88, 0.90, 0.94), vec3f(0.48, 0.52, 0.60), isDark);

  var env = select(
    mix(horizonDark, floorCol, smoothstep(0.0, -0.45, y)),
    mix(horizonDark, mix(midSky, zenithCol, smoothstep(0.15, 0.85, y)), smoothstep(0.0, 0.22, y)),
    y >= 0.0,
  );

  let darkBand = smoothstep(0.16, 0.0, abs(y - 0.06)) * (1.0 - roughness * 0.72);
  env *= 1.0 - darkBand * 0.62;

  let sharp = mix(1.0, 0.22, roughness);

  let overheadBox = smoothstep(0.54 - roughness * 0.28, 0.84, y)
    * smoothstep(0.72, 0.14, abs(d.x))
    * smoothstep(0.78, 0.18, abs(d.z));
  env += vec3f(2.9, 2.92, 2.98) * overheadBox * sharp;

  let keyDir = normalize(vec3f(-0.58, 0.38, 0.72));
  let keyDot = max(dot(d, keyDir), 0.0);
  let keySoftbox = pow(keyDot, mix(28.0, 3.0, roughness));
  env += vec3f(3.2, 3.10, 2.94) * keySoftbox * mix(1.15, 0.58, roughness);

  let rimRightDir = normalize(vec3f(0.84, 0.22, 0.49));
  let rimRight = pow(max(dot(d, rimRightDir), 0.0), mix(42.0, 4.0, roughness));
  env += vec3f(2.4, 2.58, 2.85) * rimRight * mix(1.05, 0.45, roughness);

  let rimLeftDir = normalize(vec3f(-0.88, 0.16, 0.44));
  let rimLeft = pow(max(dot(d, rimLeftDir), 0.0), mix(36.0, 4.0, roughness));
  env += vec3f(1.85, 1.98, 2.20) * rimLeft * mix(0.95, 0.4, roughness);

  let chromeStrip = smoothstep(0.11, 0.015, abs(y - 0.26)) * smoothstep(-0.1, 0.75, d.z);
  env += vec3f(1.65, 1.70, 1.80) * chromeStrip * (1.0 - roughness * 0.75);

  return env;
}

export fn evalStudioPbr(
  n: vec3f,
  v: vec3f,
  albedo: vec3f,
  metallic: f32,
  roughness: f32,
  ao: f32,
  isDark: f32,
) -> vec3f {
  let r = clamp(roughness, 0.04, 0.98);
  let nDotV = max(dot(n, v), 0.001);
  let f0 = mix(vec3f(0.04), albedo, metallic);

  let lDirs = array<vec3f, 3>(
    normalize(vec3f(-1.35, 2.25, 1.75)),
    normalize(vec3f(1.75, 1.30, 1.20)),
    normalize(vec3f(0.15, 1.60, -1.80)),
  );
  let lCols = array<vec3f, 3>(
    vec3f(2.45, 2.38, 2.26),
    vec3f(1.15, 1.24, 1.38),
    vec3f(1.10, 1.22, 1.35),
  );

  var lo = vec3f(0.0);
  for (var i: u32 = 0u; i < 3u; i = i + 1u) {
    let l = lDirs[i];
    let nDotL = max(dot(n, l), 0.0);
    if (nDotL > 0.0) {
      let h = normalize(v + l);
      let nDotH = max(dot(n, h), 0.0);
      let hDotV = max(dot(h, v), 0.0);
      let ndf = distributionGGX(nDotH, r);
      let geom = geometrySmith(nDotV, nDotL, r);
      let fres = fresnelSchlick(hDotV, f0);
      let spec = (ndf * geom * fres) / max(4.0 * nDotV * nDotL, 0.001);
      let kd = (vec3f(1.0) - fres) * (1.0 - metallic);
      lo += (kd * albedo / PI + spec) * lCols[i] * nDotL;
    }
  }

  let refl = reflect(-v, n);
  let envSpec = sampleStudioEnv(refl, r, isDark);
  let envDiff = sampleStudioEnv(n, 0.92, isDark);
  let fresEnv = fresnelSchlick(nDotV, f0);
  let kdEnv = (vec3f(1.0) - fresEnv) * (1.0 - metallic);
  let specScale = mix(1.0, 0.35, r * r);
  let ambient = (kdEnv * albedo * envDiff * 0.62 + fresEnv * envSpec * specScale * 0.95) * ao;

  return lo + ambient;
}

export fn evalWoodGrain(uv: vec2f, localPos: vec3f) -> vec3f {
  let grainCoord = vec2f(uv.x * 16.0, localPos.z * 7.5);
  let warp = valueNoise2(grainCoord * vec2f(0.55, 0.35)) * 1.4;
  let streaks = sin((uv.x * 24.0 + warp * 3.8) * PI) * 0.5 + 0.5;
  let fine = valueNoise2(vec2f(uv.x * 48.0, localPos.z * 26.0));
  let hickoryLight = vec3f(0.76, 0.53, 0.27);
  let hickoryMid = vec3f(0.60, 0.38, 0.17);
  let hickoryDark = vec3f(0.42, 0.24, 0.10);
  var col = mix(hickoryMid, hickoryLight, smoothstep(0.15, 0.85, streaks));
  col = mix(col, hickoryDark, fine * 0.24);
  let tipDarken = smoothstep(1.12, 1.45, localPos.z) * 0.08;
  return col * (1.0 - tipDarken);
}

export fn sdSegment2d(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

export fn glyphL(p: vec2f) -> f32 {
  let d1 = sdSegment2d(p, vec2f(-0.042, -0.070), vec2f(-0.042, 0.068));
  let d2 = sdSegment2d(p, vec2f(-0.042, 0.068), vec2f(0.048, 0.068));
  return min(d1, d2);
}

export fn glyphR(p: vec2f) -> f32 {
  let stem = sdSegment2d(p, vec2f(-0.048, -0.070), vec2f(-0.048, 0.068));
  let topBar = sdSegment2d(p, vec2f(-0.048, -0.070), vec2f(0.012, -0.070));
  let midBar = sdSegment2d(p, vec2f(-0.048, 0.002), vec2f(0.012, 0.002));
  let arcCenter = vec2f(0.012, -0.034);
  let q = p - arcCenter;
  let arc = select(
    min(length(p - vec2f(0.012, -0.070)), length(p - vec2f(0.012, 0.002))),
    abs(length(q) - 0.036),
    q.x >= 0.0,
  );
  let leg = sdSegment2d(p, vec2f(0.004, 0.004), vec2f(0.052, 0.068));
  return min(min(stem, min(topBar, midBar)), min(arc, leg));
}
