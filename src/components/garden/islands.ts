import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { grassFragment, grassVertex } from './shaders';

// Small seeded random so every island is different but stable between visits
export const seededRandom = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export interface IslandShape {
  radius: number;
  depth: number;
  topHeight: number;
  edge: (angle: number) => number; // rim radius at an angle
}

const SEGMENTS = 96;
const UNDER_RINGS = 18;

// Smooth 3D value noise for shaping the rock (JS side, seeded)
const hash3 = (x: number, y: number, z: number, seed: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const valueNoise = (x: number, y: number, z: number, seed: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
};

const fbm3 = (x: number, y: number, z: number, seed: number) => {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoise(x * f, y * f, z * f, seed + o * 17);
    f *= 2.1;
    amp *= 0.5;
  }
  return sum;
};

export const makeIslandShape = (radius: number, depth: number, seed: number): IslandShape => {
  const rnd = seededRandom(seed);
  const p1 = rnd() * 6.28;
  const p2 = rnd() * 6.28;
  const p3 = rnd() * 6.28;
  return {
    radius,
    depth,
    topHeight: radius * 0.07,
    edge: (a) => radius * (1 + 0.12 * Math.sin(3 * a + p1) + 0.07 * Math.sin(7 * a + p2) + 0.035 * Math.sin(13 * a + p3)),
  };
};

// Height of the grassy top at (x, z), relative to the island origin
export const topHeightAt = (shape: IslandShape, x: number, z: number) => {
  const r = Math.hypot(x, z) / shape.edge(Math.atan2(z, x));
  return shape.topHeight * (1 - Math.min(1, r) ** 2);
};

// Rock body: a gently domed top, a rounded overhanging lip, and an eroded underside that
// tapers into a craggy point. Dense and noise-shaped; the surface detail (strata, moss,
// crevices, glowing veins) comes from the rock shader.
export const makeIslandGeometry = (shape: IslandShape, seed: number): THREE.BufferGeometry => {
  const rnd = seededRandom(seed * 7 + 3);
  const positions: number[] = [];
  const indices: number[] = [];
  const rings: number[] = [];
  const s = 1 / shape.radius; // noise frequency relative to island size

  const center = positions.push(0, shape.topHeight, 0) / 3 - 1;

  const ring = (point: (a: number) => [number, number, number]) => {
    rings.push(positions.length / 3);
    for (let i = 0; i < SEGMENTS; i++) positions.push(...point((i / SEGMENTS) * Math.PI * 2));
  };

  // Top dome
  for (const f of [0.2, 0.4, 0.6, 0.78, 0.9, 0.97, 1]) {
    ring((a) => {
      const r = shape.edge(a) * f;
      return [Math.cos(a) * r, shape.topHeight * (1 - f * f), Math.sin(a) * r];
    });
  }
  // Rounded lip curling under the grass
  for (const [grow, y] of [[1.035, -0.06], [1.04, -0.16], [1.02, -0.28]]) {
    ring((a) => {
      const r = shape.edge(a) * grow;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
  }

  // Eroded underside: radius shrinks with depth, pushed in and out by 3D noise so it
  // grows lobes, overhangs and hanging crags
  const tipX = (rnd() - 0.5) * 0.4;
  const tipZ = (rnd() - 0.5) * 0.4;
  for (let k = 1; k <= UNDER_RINGS; k++) {
    const t = k / (UNDER_RINGS + 1);
    ring((a) => {
      const base = shape.edge(a) * 1.02 * Math.pow(1 - t, 1.15);
      const cx = Math.cos(a), cz = Math.sin(a);
      const n = fbm3(cx * 1.8 + 3, (-0.28 - shape.depth * t) * s * 1.6, cz * 1.8 + 3, seed) - 0.5;
      const crag = fbm3(cx * 5, t * 6, cz * 5, seed + 99) - 0.5;
      const r = Math.max(0.02, base * (1 + n * 0.9 * Math.pow(t, 0.6) + crag * 0.35 * t));
      const sag = (fbm3(cx * 2.5, 1.5, cz * 2.5, seed + 7) - 0.5) * shape.depth * 0.35 * t;
      const y = -0.28 - shape.depth * t + sag;
      // drift toward the off-center tip so the bottom isn't a perfect cone
      return [cx * r + tipX * t * t, y, cz * r + tipZ * t * t];
    });
  }
  const tip = positions.push(tipX, -0.28 - shape.depth * 1.05, tipZ) / 3 - 1;

  const first = rings[0];
  for (let i = 0; i < SEGMENTS; i++) indices.push(center, first + ((i + 1) % SEGMENTS), first + i);
  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = rings[r];
    const b0 = rings[r + 1];
    for (let i = 0; i < SEGMENTS; i++) {
      const i1 = (i + 1) % SEGMENTS;
      indices.push(a0 + i, a0 + i1, b0 + i);
      indices.push(a0 + i1, b0 + i1, b0 + i);
    }
  }
  const last = rings[rings.length - 1];
  for (let i = 0; i < SEGMENTS; i++) indices.push(last + i, last + ((i + 1) % SEGMENTS), tip);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

// Slim, slightly curved blade, 1 unit tall; instances scale and bend it
export const makeBladeGeometry = (): THREE.BufferGeometry => {
  const rows = [
    [0, 0.5],
    [0.2, 0.46],
    [0.42, 0.38],
    [0.62, 0.28],
    [0.8, 0.17],
    [0.93, 0.07],
  ];
  const pos: number[] = [];
  for (const [y, w] of rows) {
    const curl = y * y * 0.35; // leans forward toward the tip
    pos.push(-w, y, curl, w, y, curl);
  }
  pos.push(0, 1, 0.35);
  const idx: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    const a = r * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const tip = rows.length * 2;
  idx.push(tip - 2, tip - 1, tip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
};

// Random points on the grassy top
export const sampleTop = (shape: IslandShape, count: number, seed: number, keepOut = 0) => {
  const rnd = seededRandom(seed);
  const points: THREE.Vector3[] = [];
  let guard = 0;
  while (points.length < count && guard++ < count * 10) {
    const a = rnd() * Math.PI * 2;
    const r = shape.edge(a) * 0.95 * Math.sqrt(rnd());
    if (r < keepOut) continue;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    points.push(new THREE.Vector3(x, topHeightAt(shape, x, z), z));
  }
  return points;
};

// Roots hanging under the island, merged into one mesh, plus where their glowing tips are
export const makeRoots = (shape: IslandShape, count: number, seed: number) => {
  const rnd = seededRandom(seed * 13 + 5);
  const tubes: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const t = 0.15 + rnd() * 0.35;
    const r = shape.edge(a) * Math.pow(1 - t, 1.25) * 0.9;
    const start = new THREE.Vector3(Math.cos(a) * r, -0.28 - shape.depth * t, Math.sin(a) * r);
    const length = shape.depth * (0.5 + rnd() * 0.9);
    const pts = [start];
    for (let k = 1; k <= 4; k++) {
      const prev = pts[k - 1];
      pts.push(
        new THREE.Vector3(
          prev.x + (rnd() - 0.5) * 0.35 + Math.cos(a) * 0.08,
          prev.y - length / 4,
          prev.z + (rnd() - 0.5) * 0.35 + Math.sin(a) * 0.08,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    tubes.push(new THREE.TubeGeometry(curve, 12, 0.025 + rnd() * 0.02, 4, false));
    tips.push(pts[pts.length - 1]);
  }
  return { geometry: mergeGeometries(tubes), tips };
};

// Crystal shards on the rim and underside
export const makeCrystals = (shape: IslandShape, count: number, seed: number) => {
  const rnd = seededRandom(seed * 31 + 11);
  const shards: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const under = rnd() < 0.55;
    const t = under ? 0.2 + rnd() * 0.5 : 0;
    const r = shape.edge(a) * (under ? Math.pow(1 - t, 1.25) : 0.92);
    const y = under ? -0.28 - shape.depth * t : topHeightAt(shape, Math.cos(a) * r, Math.sin(a) * r);
    const dir = new THREE.Vector3(Math.cos(a), under ? -0.6 : 1.4, Math.sin(a)).normalize();
    const size = shape.radius * (0.08 + rnd() * 0.1);
    const g = new THREE.OctahedronGeometry(1, 0);
    g.scale(size * 0.45, size * 2.2, size * 0.45);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    g.translate(Math.cos(a) * r, y, Math.sin(a) * r);
    shards.push(g);
  }
  const merged = mergeGeometries(shards);

  // Crystals glow (unlit), so their facets are baked in as per-vertex brightness instead of lighting
  const normals = merged.getAttribute('normal');
  const shade = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const ny = normals.getY(i);
    const nx = normals.getX(i);
    const v = Number.isFinite(ny) && Number.isFinite(nx) ? 0.55 + 0.35 * Math.abs(ny) + 0.15 * nx : 0.7;
    shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = v;
  }
  merged.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  return merged;
};

// One grass material shared by every island so a single uniform drives all the wind
export const grassMaterial = new THREE.ShaderMaterial({
  vertexShader: grassVertex,
  fragmentShader: grassFragment,
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uBase: { value: new THREE.Color('#03140f') },
      uMid: { value: new THREE.Color('#0b4a3a') },
      uTipA: { value: new THREE.Color('#3ff0c8') },
      uTipB: { value: new THREE.Color('#ff7fb8') },
      uTipC: { value: new THREE.Color('#b78cff') },
    },
  ]),
  side: THREE.DoubleSide,
  fog: true,
  toneMapped: false,
});
