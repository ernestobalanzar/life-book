// GLSL shared by the garden materials

export const noise = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
          mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
          mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }
`;

export const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// ---------- Nebula sky with aurora (inside of a huge sphere) ----------

export const nebulaVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const nebulaFragment = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  varying vec3 vDir;
  ${noise}

  void main() {
    vec3 d = normalize(vDir);
    float t = uTime * 0.015;

    // Domain-warped clouds
    vec3 q = vec3(fbm(d * 2.2 + t), fbm(d * 2.2 + 5.2 - t), fbm(d * 2.2 + 9.1));
    float clouds = fbm(d * 2.6 + q * 1.6);
    float wisps = fbm(d * 6.0 + q * 2.5 + 3.0);

    // Palette drifts through her colors as the journey moves on:
    // violet -> teal -> magenta -> green
    float p = uProgress * 3.0;
    vec3 violet = vec3(0.32, 0.10, 0.55);
    vec3 teal = vec3(0.02, 0.38, 0.45);
    vec3 magenta = vec3(0.55, 0.06, 0.38);
    vec3 green = vec3(0.08, 0.40, 0.18);
    vec3 a = mix(violet, teal, smoothstep(0.0, 1.0, p));
    a = mix(a, magenta, smoothstep(1.0, 2.0, p));
    a = mix(a, green, smoothstep(2.0, 3.0, p));
    vec3 b = mix(teal, magenta, smoothstep(0.0, 1.5, p));
    b = mix(b, violet, smoothstep(1.5, 3.0, p));

    vec3 col = vec3(0.012, 0.008, 0.035);
    col += a * pow(clouds, 2.2) * 1.1;
    col += b * pow(wisps, 3.0) * 0.9;

    // Aurora curtains above the horizon
    float az = atan(d.x, d.z);
    float curtain = fbm(vec3(az * 3.0, uTime * 0.05, 1.7));
    float band = smoothstep(0.08, 0.22, d.y) * (1.0 - smoothstep(0.3, 0.6, d.y + (curtain - 0.5) * 0.25));
    float streaks = pow(noise(vec3(az * 60.0, d.y * 2.0, uTime * 0.2)), 2.0);
    vec3 auroraCol = mix(vec3(0.1, 0.9, 0.6), vec3(0.8, 0.2, 0.9), smoothstep(0.15, 0.45, d.y));
    col += auroraCol * band * smoothstep(0.35, 0.75, curtain) * (0.4 + streaks) * 0.55;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------- Cosmic cloud sea below the islands ----------

export const cloudSeaVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const cloudSeaFragment = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec3 vWorld;
  ${noise}

  void main() {
    vec2 xz = vWorld.xz * uScale;
    float n = fbm(vec3(xz, uTime * 0.02));
    float n2 = fbm(vec3(xz * 2.3 + n * 2.0, uTime * 0.035));
    float density = smoothstep(0.38, 0.78, n * 0.55 + n2 * 0.55);
    float fade = 1.0 - smoothstep(120.0, 360.0, length(vWorld.xz - cameraPosition.xz));
    vec3 col = mix(uColorA, uColorB, smoothstep(0.3, 0.7, n2)) * (0.45 + density * 0.9);
    gl_FragColor = vec4(col, density * fade * uOpacity);
  }
`;

// ---------- Her flower, growing out of the island ----------
// The cutout grows from the stem upward behind a noisy, glowing front.

export const flowerFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBloom;
  uniform float uFocus;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uRim;
  varying vec2 vUv;
  ${noise}

  void main() {
    vec4 tex = texture2D(uMap, vUv);

    // Fully grown: skip the (expensive) noisy growth front entirely
    if (uBloom > 0.995) {
      float a = tex.a * uOpacity;
      if (a < 0.004) discard;
      gl_FragColor = vec4(tex.rgb * (0.92 + 0.22 * uFocus), a);
      return;
    }

    float n = fbm(vec3(vUv * vec2(7.0, 3.0), uSeed + uTime * 0.1));
    float front = uBloom * 1.3 - 0.12;
    float h = vUv.y + (n - 0.5) * 0.22;
    float grown = smoothstep(front, front - 0.06, h);

    float opening = 1.0 - smoothstep(0.85, 1.0, uBloom);
    float rim = smoothstep(0.06, 0.0, abs(h - front)) * smoothstep(0.02, 0.3, tex.a) * opening;

    vec3 color = tex.rgb * (0.92 + 0.22 * uFocus) + uRim * rim * 2.2;
    float alpha = max(tex.a * grown, rim * 0.9) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

// ---------- Soft round glow (seeds, halos) ----------

export const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float glow = pow(max(1.0 - d, 0.0), 2.5);
    float core = pow(max(1.0 - d * 3.0, 0.0), 2.0);
    vec3 col = uColor * glow + vec3(1.0) * core;
    gl_FragColor = vec4(col, (glow + core) * uOpacity);
  }
`;

// ---------- Bioluminescent grass (instanced blades swaying in the wind) ----------

export const grassVertex = /* glsl */ `
  uniform float uTime;
  attribute float aRand;
  varying float vH;
  varying float vRand;
  varying float vFacing;
  #include <fog_pars_vertex>
  void main() {
    vH = clamp(position.y, 0.0, 1.0);
    vRand = aRand;
    vec4 base = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);

    // Rolling gusts across the garden plus a per-blade flutter
    float gust = sin(uTime * 0.6 + base.x * 0.12 + base.z * 0.18) * 0.5 + 0.5;
    float wind = sin(uTime * 1.7 + base.x * 0.9 + base.z * 0.6 + aRand * 6.28) * (0.25 + gust * 0.6);
    float flutter = sin(uTime * 6.0 + aRand * 40.0) * 0.04;
    float bend = vH * vH;
    world.x += (wind + flutter) * bend * 0.2;
    world.z += wind * bend * 0.08;

    // How much the blade faces the camera (for light shining through it)
    vec3 bladeNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
    vFacing = abs(dot(bladeNormal, normalize(cameraPosition - world.xyz)));

    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

export const grassFragment = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uMid;
  uniform vec3 uTipA;
  uniform vec3 uTipB;
  uniform vec3 uTipC;
  varying float vH;
  varying float vRand;
  varying float vFacing;
  #include <fog_pars_fragment>
  void main() {
    // Most blades teal/mint, some pink, a few violet
    vec3 tip = vRand < 0.62 ? uTipA : (vRand < 0.86 ? uTipB : uTipC);
    vec3 col = mix(uBase, uMid, smoothstep(0.0, 0.45, vH));
    col = mix(col, tip, smoothstep(0.35, 1.0, vH));
    col *= 0.7 + 0.6 * fract(vRand * 13.7);          // per-blade brightness variation
    col *= 0.55 + 0.45 * vH;                          // self-shadowing toward the roots
    col += tip * pow(vH, 3.0) * (1.0 - vFacing) * 0.6; // light glowing through thin edges
    if (vRand > 0.93) col += tip * smoothstep(0.82, 1.0, vH) * 2.5; // a few glowing tips
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }
`;

// ---------- Stardust waterfall (particles spilling off an island) ----------

export const fallVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uLength;
  attribute float aPhase;
  attribute float aSpread;
  varying float vLife;
  void main() {
    float t = fract(uTime * 0.22 + aPhase);
    vec3 p = position;
    p.x += aSpread * (0.15 + t * 0.9);
    p.z += t * 0.9 + sin(t * 9.0 + aPhase * 30.0) * 0.05;
    p.y -= t * t * uLength;
    vLife = t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (1.0 - t * 0.5) * (300.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

export const fallFragment = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying float vLife;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 1.8);
    vec3 col = mix(uColorA, uColorB, vLife);
    float life = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
    gl_FragColor = vec4(col * 1.6, a * life);
  }
`;

// ---------- Soft colored points (galaxy) ----------

export const pointsVertex = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (300.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

export const pointsFragment = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 2.0);
    gl_FragColor = vec4(vColor, a);
  }
`;

// ---------- Ringed planet ----------

export const planetVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vWorld;
  void main() {
    vLocal = position;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const planetFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLight;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vWorld;
  ${noise}

  void main() {
    vec3 n = normalize(vNormal);
    vec3 p = normalize(vLocal);
    float warp = fbm(p * 3.0 + vec3(uTime * 0.01, 0.0, 0.0));
    float bands = sin(p.y * 18.0 + warp * 5.0) * 0.5 + 0.5;
    vec3 col = mix(vec3(0.42, 0.12, 0.45), vec3(0.95, 0.45, 0.35), bands);
    col = mix(col, vec3(0.2, 0.55, 0.75), smoothstep(0.6, 0.9, fbm(p * 6.0 + 4.0)));

    float light = clamp(dot(n, normalize(uLight)) * 0.8 + 0.25, 0.04, 1.0);
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
    gl_FragColor = vec4(col * light * 0.85 + vec3(0.4, 0.8, 1.0) * rim * 0.9, 1.0);
  }
`;

export const ringVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ringFragment = /* glsl */ `
  uniform float uInner;
  uniform float uOuter;
  varying vec2 vPos;
  ${noise}

  void main() {
    float r = (length(vPos) - uInner) / (uOuter - uInner);
    float bands = noise(vec3(r * 40.0, 0.0, 0.0)) * 0.6 + noise(vec3(r * 120.0, 3.0, 0.0)) * 0.4;
    float edge = smoothstep(0.0, 0.08, r) * (1.0 - smoothstep(0.9, 1.0, r));
    vec3 col = mix(vec3(0.9, 0.6, 0.85), vec3(0.45, 0.85, 0.95), r);
    gl_FragColor = vec4(col, bands * edge * 0.55);
  }
`;

// ---------- Flower depth (so depth of field keeps the drawing sharp) ----------
// The flower itself is transparent and doesn't write depth; this invisible copy writes depth
// wherever the drawing is solid, using the same growth mask.

export const flowerDepthFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBloom;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  ${noise}

  void main() {
    float a = texture2D(uMap, vUv).a;
    if (uBloom < 0.995) {
      float n = fbm(vec3(vUv * vec2(7.0, 3.0), uSeed + uTime * 0.1));
      float front = uBloom * 1.3 - 0.12;
      float h = vUv.y + (n - 0.5) * 0.22;
      a *= smoothstep(front, front - 0.06, h);
    }
    if (a < 0.5) discard;
    gl_FragColor = vec4(0.0);
  }
`;

// ---------- Cosmic mist around each flower ----------
// Soft swirling nebula wisps; the swirl tightens toward the center like a small galaxy.

export const mistFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSeed;
  uniform float uSpin;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;
  ${noise}

  void main() {
    vec2 c = (vUv - 0.5) * 2.0;
    float r = length(c);
    if (r >= 1.0) discard;

    // Swirl the coordinates more toward the center
    float angle = uSpin * (uTime * 0.06 + (1.0 - r) * 1.8);
    float s = sin(angle);
    float k = cos(angle);
    vec2 q = vec2(k * c.x - s * c.y, s * c.x + k * c.y);

    float n = fbm(vec3(q * 1.8, uSeed + uTime * 0.025));
    float n2 = fbm(vec3(q * 3.6 + n * 1.5, uSeed * 1.7 - uTime * 0.035));
    float density = smoothstep(0.38, 0.82, n * 0.55 + n2 * 0.55);
    density *= 1.0 - smoothstep(0.35, 1.0, r);   // soft round edge

    vec3 col = mix(uColorA, uColorB, smoothstep(0.3, 0.75, n2));
    col *= 0.55 + density * 0.9;
    gl_FragColor = vec4(col, density * uOpacity);
  }
`;

export const motesVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aAngle;
  attribute float aRadius;
  attribute float aHeight;
  attribute float aSpeed;
  attribute float aSize;
  varying float vTwinkle;
  void main() {
    float a = aAngle + uTime * aSpeed;
    vec3 p = vec3(cos(a) * aRadius, aHeight + sin(uTime * 0.7 + aAngle * 3.0) * 0.12, sin(a) * aRadius * 0.55);
    vTwinkle = 0.5 + 0.5 * sin(uTime * 2.5 + aAngle * 17.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * uPixelRatio * (40.0 / max(-mv.z, 0.5));
    gl_Position = projectionMatrix * mv;
  }
`;

export const motesFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(1.0 - d, 0.0), 2.0);
    float core = pow(max(1.0 - d * 2.5, 0.0), 2.0);
    gl_FragColor = vec4(uColor * 1.5 + core, (glow + core) * vTwinkle * uOpacity);
  }
`;
