import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { seededRandom } from './islands';
import { mistFragment, motesFragment, motesVertex, uvVertex } from './shaders';

// Mist only draws near the camera; further away it would be lost in the haze anyway
const MIST_FAR = 45;
const MOTES = 70;

interface FlowerMistProps {
  width: number;
  height: number;
  color: string; // the flower's glow color
  accent: string; // a second color drifting through the mist
  seed: number;
  bloom: { value: number }; // the flower's growth (0..1); mist rises once it's fully grown
}

// Swirling cosmic mist and orbiting stardust that gather around a flower after it blooms
const FlowerMist: React.FC<FlowerMistProps> = ({ width, height, color, accent, seed, bloom }) => {
  const group = useRef<THREE.Group>(null);
  const opacity = useRef(0);
  const world = useMemo(() => new THREE.Vector3(), []);

  // One material per wisp so each can swirl its own way; they share the opacity
  const wisps = useMemo(() => {
    const rnd = seededRandom(seed * 41 + 7);
    const layout: { position: [number, number, number]; size: [number, number]; strength: number }[] = [
      { position: [0, height * 0.58, -0.45], size: [width * 2.0, height * 1.7], strength: 1.2 }, // halo behind
      { position: [-width * 0.55, height * 0.4, 0.15], size: [width * 1.2, height * 1.2], strength: 1.0 }, // left
      { position: [width * 0.55, height * 0.5, 0.1], size: [width * 1.2, height * 1.2], strength: 1.0 }, // right
      { position: [0, 0.35, 0.45], size: [width * 2.4, 1.5], strength: 1.15 }, // ground mist
      { position: [width * 0.1, height * 0.25, 0.7], size: [width * 1.4, height * 0.9], strength: 0.45 }, // faint veil in front
    ];
    return layout.map((w, i) => ({
      ...w,
      material: new THREE.ShaderMaterial({
        vertexShader: uvVertex,
        fragmentShader: mistFragment,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uSeed: { value: seed * 3.1 + i * 11.7 },
          uSpin: { value: (i % 2 === 0 ? 1 : -1) * (0.6 + rnd() * 0.8) },
          uColorA: { value: new THREE.Color(i % 2 ? accent : color).multiplyScalar(0.9) },
          uColorB: { value: new THREE.Color(i % 2 ? color : accent).lerp(new THREE.Color('#ffffff'), 0.25) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    }));
  }, [width, height, color, accent, seed]);

  const motes = useMemo(() => {
    const rnd = seededRandom(seed * 53 + 3);
    const angle = new Float32Array(MOTES);
    const radius = new Float32Array(MOTES);
    const heightAttr = new Float32Array(MOTES);
    const speed = new Float32Array(MOTES);
    const size = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) {
      angle[i] = rnd() * Math.PI * 2;
      radius[i] = width * (0.45 + rnd() * 0.6);
      heightAttr[i] = 0.2 + rnd() * height * 1.05;
      speed[i] = (rnd() < 0.5 ? -1 : 1) * (0.15 + rnd() * 0.35);
      size[i] = 0.9 + rnd() * 1.8;
    }
    const geometry = new THREE.BufferGeometry();
    // Positions are computed in the shader; this only sets the vertex count and bounds
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    geometry.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));
    geometry.setAttribute('aRadius', new THREE.BufferAttribute(radius, 1));
    geometry.setAttribute('aHeight', new THREE.BufferAttribute(heightAttr, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: motesVertex,
      fragmentShader: motesFragment,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { geometry, material };
  }, [width, height, color, seed]);

  useFrame(({ clock, camera, gl }, rawDelta) => {
    if (!group.current) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = clock.elapsedTime;

    // Rises after the flower has finished growing; sinks away if the journey rewinds
    const grown = THREE.MathUtils.smoothstep(bloom.value, 0.85, 1);
    group.current.getWorldPosition(world);
    const near = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(world), MIST_FAR * 0.7, MIST_FAR);
    const goal = grown * near;
    opacity.current += (goal - opacity.current) * (1 - Math.exp(-(goal > opacity.current ? 0.8 : 2.5) * dt));

    const visible = opacity.current > 0.01;
    group.current.visible = visible;
    if (!visible) return;

    for (const w of wisps) {
      w.material.uniforms.uTime.value = t;
      w.material.uniforms.uOpacity.value = opacity.current * w.strength;
    }
    motes.material.uniforms.uTime.value = t;
    motes.material.uniforms.uPixelRatio.value = gl.getPixelRatio();
    motes.material.uniforms.uOpacity.value = opacity.current;
  });

  return (
    <group ref={group} visible={false}>
      {wisps.map((w, i) => (
        <mesh key={i} material={w.material} position={w.position}>
          <planeGeometry args={w.size} />
        </mesh>
      ))}
      <points geometry={motes.geometry} material={motes.material} frustumCulled={false} />
    </group>
  );
};

export default FlowerMist;
