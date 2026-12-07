import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  makeBladeGeometry,
  makeCrystals,
  makeIslandGeometry,
  makeIslandShape,
  makeRoots,
  sampleTop,
  seededRandom,
  grassMaterial,
  type IslandShape,
} from './islands';
import { fallFragment, fallVertex } from './shaders';
import { makeRockMaterial } from './rockMaterial';

const DETAIL_DISTANCE = 70;

const bladeGeometry = makeBladeGeometry();
const budGeometry = new THREE.SphereGeometry(1, 8, 6);
const rootMaterial = new THREE.MeshStandardMaterial({ color: '#2b1d3d', roughness: 1 });
const budMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });

interface FloatingIslandProps {
  seed: number;
  radius: number;
  depth: number;
  position: [number, number, number];
  color: string; // glow color for crystals, buds and stardust
  grass: number;
  waterfall?: boolean;
  keepOut?: number; // leave the middle clear, where a flower stands
  bob?: number;
  children?: React.ReactNode;
}

const FloatingIsland: React.FC<FloatingIslandProps> = ({
  seed,
  radius,
  depth,
  position,
  color,
  grass,
  waterfall = false,
  keepOut = 0,
  bob = 0.15,
  children,
}) => {
  const group = useRef<THREE.Group>(null);
  const shape = useMemo(() => makeIslandShape(radius, depth, seed), [radius, depth, seed]);
  const rock = useMemo(() => makeIslandGeometry(shape, seed), [shape, seed]);
  const rockMaterial = useMemo(() => makeRockMaterial(color, depth, radius, seed), [color, depth, radius, seed]);
  const roots = useMemo(() => makeRoots(shape, Math.round(4 + radius * 2.5), seed), [shape, radius, seed]);
  const crystals = useMemo(() => makeCrystals(shape, Math.round(3 + radius * 2), seed), [shape, radius, seed]);
  const crystalMaterial = useMemo(
    () =>
      // Unlit on purpose: the lit version produced NaN pixels on some crystal faces,
      // which bloom spread into full-screen black flashes
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(1.8),
        vertexColors: true,
        toneMapped: false,
      }),
    [color],
  );

  const detail = useRef<THREE.Group>(null);

  useFrame(({ clock, camera }) => {
    if (!group.current) return;
    const t = clock.elapsedTime;
    group.current.position.y = position[1] + Math.sin(t * 0.4 + seed) * bob;
    group.current.rotation.z = Math.sin(t * 0.25 + seed * 2) * 0.012;
    // Grass, buds and stardust only draw up close; further away the haze hides them anyway
    if (detail.current) detail.current.visible = camera.position.distanceTo(group.current.position) < DETAIL_DISTANCE;
  });

  return (
    <group ref={group} position={position}>
      <mesh geometry={rock} material={rockMaterial} />
      <mesh geometry={roots.geometry} material={rootMaterial} />
      <mesh geometry={crystals} material={crystalMaterial} />
      <group ref={detail}>
        <Grass shape={shape} count={grass} seed={seed} keepOut={keepOut} />
        <Buds shape={shape} tips={roots.tips} seed={seed} color={color} keepOut={keepOut} />
        {waterfall && <Waterfall shape={shape} seed={seed} color={color} />}
      </group>
      {children}
    </group>
  );
};

// ---------- Grass ----------

const Grass: React.FC<{ shape: IslandShape; count: number; seed: number; keepOut: number }> = ({ shape, count, seed, keepOut }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const points = useMemo(() => sampleTop(shape, count, seed * 3 + 1, keepOut * 0.35), [shape, count, seed, keepOut]);
  const geometry = useMemo(() => {
    const rnd = seededRandom(seed * 17);
    const g = bladeGeometry.clone();
    g.setAttribute('aRand', new THREE.InstancedBufferAttribute(new Float32Array(points.map(() => rnd())), 1));
    return g;
  }, [points, seed]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const rnd = seededRandom(seed * 19);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const e = new THREE.Euler();
    points.forEach((p, i) => {
      const height = 0.13 + rnd() * 0.3 + (rnd() < 0.1 ? 0.25 : 0);
      e.set((rnd() - 0.5) * 0.4, rnd() * Math.PI, (rnd() - 0.5) * 0.4);
      q.setFromEuler(e);
      s.set(0.026 + rnd() * 0.03, height, height);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [points, seed]);

  return (
    <instancedMesh ref={ref} args={[geometry, grassMaterial, points.length]} />
  );
};

// ---------- Glowing buds in the grass and at the root tips ----------

const Buds: React.FC<{ shape: IslandShape; tips: THREE.Vector3[]; seed: number; color: string; keepOut: number }> = ({
  shape,
  tips,
  seed,
  color,
  keepOut,
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const top = useMemo(
    () => sampleTop(shape, Math.round(10 + shape.radius * 12), seed * 5 + 2, keepOut * 0.5),
    [shape, seed, keepOut],
  );

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const rnd = seededRandom(seed * 23);
    const palette = [color, '#ffd23f', '#ff6fae', '#2fe0c8', '#ffffff'];
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const all = [...top.map((p) => ({ p: p.clone().setY(p.y + 0.08 + rnd() * 0.25), s: 0.016 + rnd() * 0.02 })), ...tips.map((p) => ({ p, s: 0.04 }))];
    all.forEach(({ p, s }, i) => {
      m.makeScale(s, s, s).setPosition(p);
      mesh.setMatrixAt(i, m);
      c.set(palette[Math.floor(rnd() * palette.length)]).multiplyScalar(2.2);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [top, tips, seed, color]);

  return <instancedMesh ref={ref} args={[budGeometry, budMaterial, top.length + tips.length]} />;
};

// ---------- Stardust waterfall spilling off the rim ----------

const FALL_PARTICLES = 260;

const Waterfall: React.FC<{ shape: IslandShape; seed: number; color: string }> = ({ shape, seed, color }) => {
  const { geometry, material, position, rotationY } = useMemo(() => {
    const rnd = seededRandom(seed * 29);
    const angle = rnd() * Math.PI * 2;
    const r = shape.edge(angle) * 0.98;
    const pos = new Float32Array(FALL_PARTICLES * 3);
    const phase = new Float32Array(FALL_PARTICLES);
    const spread = new Float32Array(FALL_PARTICLES);
    for (let i = 0; i < FALL_PARTICLES; i++) {
      pos[i * 3] = (rnd() - 0.5) * 0.45;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = 0;
      phase[i] = rnd();
      spread[i] = (rnd() - 0.5) * 0.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aSpread', new THREE.BufferAttribute(spread, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: fallVertex,
      fragmentShader: fallFragment,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 0.09 },
        uLength: { value: shape.depth * 3.5 },
        uColorA: { value: new THREE.Color('#bff8ff') },
        uColorB: { value: new THREE.Color(color) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return {
      geometry: g,
      material: m,
      position: [Math.cos(angle) * r, 0, Math.sin(angle) * r] as [number, number, number],
      // local +z points outward from the island
      rotationY: Math.atan2(Math.cos(angle), Math.sin(angle)),
    };
  }, [shape, seed, color]);

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <points geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
};

export default FloatingIsland;
