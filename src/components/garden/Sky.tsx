import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Journey } from './journey';
import { seededRandom } from './islands';
import {
  cloudSeaFragment,
  cloudSeaVertex,
  nebulaFragment,
  nebulaVertex,
  planetFragment,
  planetVertex,
  pointsFragment,
  pointsVertex,
  ringFragment,
  ringVertex,
} from './shaders';

// ---------- Nebula + aurora ----------

export const Nebula: React.FC<{ journey: React.MutableRefObject<Journey>; count: number }> = ({ journey, count }) => {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: nebulaVertex,
        fragmentShader: nebulaFragment,
        uniforms: { uTime: { value: 0 }, uProgress: { value: 0 } },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );

  useFrame(({ clock, camera }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uProgress.value = THREE.MathUtils.clamp(journey.current.p / (count + 1), 0, 1);
    // Follows the camera so the sky is always infinitely far away
    ref.current?.position.copy(camera.position);
  });

  return (
    <mesh ref={ref} material={material} renderOrder={-2}>
      <sphereGeometry args={[600, 48, 32]} />
    </mesh>
  );
};

// ---------- Sea of cosmic clouds below the garden ----------

interface CloudLayerProps {
  y: number;
  scale: number;
  opacity: number;
  colorA: string;
  colorB: string;
}

const CloudLayer: React.FC<CloudLayerProps> = ({ y, scale, opacity, colorA, colorB }) => {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudSeaVertex,
        fragmentShader: cloudSeaFragment,
        uniforms: {
          uTime: { value: 0 },
          uScale: { value: scale },
          uOpacity: { value: opacity },
          uColorA: { value: new THREE.Color(colorA) },
          uColorB: { value: new THREE.Color(colorB) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [scale, opacity, colorA, colorB],
  );

  useFrame(({ clock, camera }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    // The pattern lives in world space, so the plane can follow the camera forever
    ref.current?.position.set(camera.position.x, y, camera.position.z);
  });

  return (
    <mesh ref={ref} material={material} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
      <planeGeometry args={[800, 800]} />
    </mesh>
  );
};

export const CloudSea: React.FC = () => (
  <>
    <CloudLayer y={-18} scale={0.025} opacity={0.8} colorA="#2a1055" colorB="#6a2a8a" />
    <CloudLayer y={-11} scale={0.05} opacity={0.35} colorA="#173a5a" colorB="#b0428a" />
  </>
);

// ---------- Ringed planet ----------

export const Planet: React.FC<{ position: [number, number, number]; radius: number }> = ({ position, radius }) => {
  const group = useRef<THREE.Group>(null);
  const planet = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: planetVertex,
        fragmentShader: planetFragment,
        uniforms: { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 0.6, 0.8) } },
      }),
    [],
  );
  const inner = radius * 1.4;
  const outer = radius * 2.4;
  const ring = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        uniforms: { uInner: { value: inner }, uOuter: { value: outer } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [inner, outer],
  );

  useFrame(({ clock }) => {
    planet.uniforms.uTime.value = clock.elapsedTime;
    if (group.current) group.current.rotation.y = clock.elapsedTime * 0.02;
  });

  return (
    <group position={position} rotation={[0.35, 0, 0.25]}>
      <group ref={group}>
        <mesh material={planet}>
          <sphereGeometry args={[radius, 64, 48]} />
        </mesh>
      </group>
      <mesh material={ring} rotation={[-Math.PI / 2 + 0.15, 0, 0]}>
        <ringGeometry args={[inner, outer, 128, 1]} />
      </mesh>
    </group>
  );
};

// ---------- Distant spiral galaxy ----------

export const Galaxy: React.FC<{ position: [number, number, number]; count?: number }> = ({ position, count = 9000 }) => {
  const ref = useRef<THREE.Points>(null);

  const { geometry, material } = useMemo(() => {
    const rnd = seededRandom(42);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const inside = new THREE.Color('#ffd6a8');
    const outsideA = new THREE.Color('#7a5cff');
    const outsideB = new THREE.Color('#ff5fa8');
    const arms = 3;
    const radius = 60;

    for (let i = 0; i < count; i++) {
      const r = Math.pow(rnd(), 1.6) * radius;
      const branch = ((i % arms) / arms) * Math.PI * 2;
      const spin = r * 0.09;
      const scatter = (v: number) => Math.pow(rnd(), 3) * (rnd() < 0.5 ? 1 : -1) * v * (0.25 + r / radius);
      pos[i * 3] = Math.cos(branch + spin) * r + scatter(8);
      pos[i * 3 + 1] = scatter(2.5);
      pos[i * 3 + 2] = Math.sin(branch + spin) * r + scatter(8);

      const c = inside.clone().lerp(rnd() < 0.5 ? outsideA : outsideB, Math.min(1, r / radius * 1.4));
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      size[i] = 1.5 + rnd() * 3.5;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: pointsVertex,
      fragmentShader: pointsFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { geometry: g, material: m };
  }, [count]);

  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.015;
  });

  return (
    <group position={position} rotation={[0.9, 0.3, 0.2]}>
      <points ref={ref} geometry={geometry} material={material} />
    </group>
  );
};

// ---------- Fireflies ----------
// (Replaces drei's <Sparkles>, whose shader divides by the distance to the point center and
// returns Infinity on the exact center pixel; bloom then spreads it into a black screen.)

const fireflyVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.35 + aPhase * 6.28) * 0.6;
    p.y += sin(uTime * 0.5 + aPhase * 12.0) * 0.5;
    p.z += cos(uTime * 0.3 + aPhase * 9.0) * 0.6;
    vColor = aColor;
    vTwinkle = 0.55 + 0.45 * sin(uTime * 2.0 + aPhase * 40.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * uPixelRatio * (40.0 / max(-mv.z, 0.5));
    gl_Position = projectionMatrix * mv;
  }
`;

const fireflyFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(1.0 - d, 0.0), 2.0);
    float core = pow(max(1.0 - d * 2.5, 0.0), 2.0);
    gl_FragColor = vec4(vColor * 1.6 + core, (glow + core) * vTwinkle);
  }
`;

interface FirefliesProps {
  count: number;
  colors: string[];
  size: [number, number, number];
  position: [number, number, number];
}

export const Fireflies: React.FC<FirefliesProps> = ({ count, colors, size, position }) => {
  const { geometry, material } = useMemo(() => {
    const rnd = seededRandom(1234);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phase = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rnd() - 0.5) * size[0];
      pos[i * 3 + 1] = (rnd() - 0.5) * size[1];
      pos[i * 3 + 2] = (rnd() - 0.5) * size[2];
      c.set(colors[i % colors.length]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sizes[i] = 1.5 + rnd() * 2.5;
      phase[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: fireflyVertex,
      fragmentShader: fireflyFragment,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { geometry: g, material: m };
  }, [count, colors, size]);

  useFrame(({ clock, gl }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uPixelRatio.value = gl.getPixelRatio();
  });

  return <points geometry={geometry} material={material} position={position} frustumCulled={false} />;
};

// ---------- Shooting stars ----------

const STREAKS = 3;

export const ShootingStars: React.FC = () => {
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const state = useRef(
    Array.from({ length: STREAKS }, (_, i) => ({
      start: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      age: 0,
      wait: 2 + i * 3.5,
    })),
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
            float a = pow(vUv.x, 3.0) * pow(across, 2.0) * uOpacity;
            gl_FragColor = vec4(vec3(1.0, 0.92, 1.0) * 2.0, a);
          }
        `,
        uniforms: { uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );
  const materials = useMemo(() => Array.from({ length: STREAKS }, () => material.clone()), [material]);

  useFrame(({ camera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    state.current.forEach((s, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      if (s.wait > 0) {
        s.wait -= dt;
        mesh.visible = false;
        if (s.wait <= 0) {
          // Spawn somewhere in the upper sky ahead of the camera
          const forward = new THREE.Vector3();
          camera.getWorldDirection(forward);
          s.start
            .copy(camera.position)
            .addScaledVector(forward, 160)
            .add(new THREE.Vector3((Math.random() - 0.5) * 220, 50 + Math.random() * 60, (Math.random() - 0.5) * 80));
          s.dir.set(Math.random() < 0.5 ? -1 : 1, -0.35 - Math.random() * 0.3, (Math.random() - 0.5) * 0.4).normalize();
          s.age = 0;
        }
        return;
      }
      s.age += dt;
      const life = 1.3;
      const t = s.age / life;
      if (t >= 1) {
        s.wait = 3 + Math.random() * 7;
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.copy(s.start).addScaledVector(s.dir, t * 140);
      mesh.lookAt(camera.position);
      mesh.rotateZ(Math.atan2(s.dir.y, s.dir.x));
      materials[i].uniforms.uOpacity.value = Math.sin(t * Math.PI);
    });
  });

  return (
    <>
      {materials.map((m, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          material={m}
          visible={false}
        >
          <planeGeometry args={[28, 0.5]} />
        </mesh>
      ))}
    </>
  );
};
