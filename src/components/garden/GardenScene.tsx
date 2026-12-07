import { memo, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { DepthOfFieldEffect, ShaderPass, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import type { FlowerTexture } from './textures';
import {
  FLOWER_HEIGHT,
  FLOWER_WIDTH,
  SPACING,
  buildPath,
  legDuration,
  placeFlower,
  stationFromTimeline,
  type Journey,
} from './journey';
import FloatingIsland from './FloatingIsland';
import FlowerMist from './FlowerMist';
import { grassMaterial, seededRandom } from './islands';
import { CloudSea, Fireflies, Galaxy, Nebula, Planet, ShootingStars } from './Sky';
import { flowerDepthFragment, flowerFragment, glowFragment, uvVertex } from './shaders';

// Colors pulled from her drawings, used for glows, crystals and fireflies
const PALETTE = ['#ff4f7b', '#2fe0c8', '#ffd23f', '#a259ff', '#5cff7a', '#ff8a3d'];

export interface JourneyStatus {
  activeIndex: number | null; // flower currently being visited
  ended: boolean;
}

interface GardenSceneProps {
  journey: React.MutableRefObject<Journey>;
  count: number; // total flowers in the garden (fixed, so the layout never shifts while loading)
  flowers: (FlowerTexture | null)[];
  constellations: (FlowerTexture | null)[];
  progressBar: React.RefObject<HTMLDivElement | null>;
  onStatus: (status: JourneyStatus) => void;
  lite: boolean; // phones and small screens get a lighter garden
  started: boolean; // the welcome screen only shows the sky; the garden appears on play
  onContextLost: () => void;
}

// Memoized so caption/progress updates on the page never re-render the 3D scene
const GardenScene: React.FC<GardenSceneProps> = memo(({ onContextLost, ...props }) => {
  // Resolution is chosen once and never changes while running: resizing the canvas
  // mid-journey shows an empty frame, which looked like a black flash.
  const dpr = props.lite ? 1 : Math.min(window.devicePixelRatio, 1.25);

  return (
    <Canvas
      dpr={dpr}
      camera={{ fov: 50, near: 0.1, far: 1500, position: [0, 2.5, 12] }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      style={{ position: 'fixed', inset: 0, background: '#03020a' }}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', onContextLost)}
    >
      <Garden {...props} />
    </Canvas>
  );
});

const flowerSize = (aspect: number) => {
  const height = Math.min(FLOWER_HEIGHT, FLOWER_WIDTH / aspect);
  return { width: height * aspect, height };
};

const FIREFLY_COLORS = PALETTE.slice(0, 4);

const Garden: React.FC<Omit<GardenSceneProps, 'onContextLost'>> = ({
  journey,
  count,
  flowers,
  constellations,
  progressBar,
  onStatus,
  lite,
  started,
}) => {
  const gardenLength = (count + 1) * SPACING;
  const fireflyArea = useMemo<[number, number, number]>(() => [22, 10, gardenLength + 30], [gardenLength]);

  useFrame(({ clock }) => {
    grassMaterial.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <>
      <fog attach="fog" args={['#0b0620', 45, 230]} />
      <hemisphereLight args={['#9a7cff', '#0c3a48', 0.9]} />
      <directionalLight position={[-30, 40, 20]} intensity={1.1} color="#ffd9f0" />
      <directionalLight position={[40, -10, -30]} intensity={0.6} color="#3fd8ff" />

      <CameraRig journey={journey} count={count} progressBar={progressBar} onStatus={onStatus} />

      <Nebula journey={journey} count={count} />
      <Stars radius={300} depth={150} count={lite ? 3000 : 6000} factor={5} saturation={0.6} fade speed={0.6} />
      <CloudSea />
      <Planet position={[-150, 55, -gardenLength * 0.6]} radius={34} />
      <Galaxy position={[170, 90, -gardenLength - 120]} count={lite ? 4000 : 9000} />
      <ShootingStars />

      {/* Fireflies drifting along the path */}
      <Fireflies count={lite ? 280 : 600} colors={FIREFLY_COLORS} size={fireflyArea} position={[0, 1.5, -gardenLength / 2]} />

      {started && (
        <>
          {flowers.map((flower, i) =>
            flower ? (
              <FlowerIsland key={i} index={i} count={count} flower={flower} journey={journey} lite={lite} />
            ) : null,
          )}

          <FillerIslands count={lite ? 10 : 22} gardenLength={gardenLength} lite={lite} />

          {constellations.map((flower, i) =>
            flower ? (
              <Constellation key={i} index={i} total={constellations.length} flower={flower} gardenLength={gardenLength} />
            ) : null,
          )}
        </>
      )}

      <PostEffects lite={lite} />
    </>
  );
};

// Bloom spreads any NaN/Infinity pixel across the whole screen as a black flash, and some
// GPUs produce the odd one. This pass cleans the image before bloom ever sees it.
const sanitizeMaterial = new THREE.ShaderMaterial({
  uniforms: { inputBuffer: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = position.xy * 0.5 + 0.5;
      gl_Position = vec4(position.xy, 1.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D inputBuffer;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(inputBuffer, vUv);
      if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = clamp(c, 0.0, 32.0);
    }
  `,
  depthWrite: false,
  depthTest: false,
});

// Where the camera is looking; depth of field keeps this point sharp
const focusPoint = new THREE.Vector3(0, 0, -SPACING * 3);

const PostEffects: React.FC<{ lite: boolean }> = memo(({ lite }) => {
  const sanitize = useMemo(() => new ShaderPass(sanitizeMaterial, 'inputBuffer'), []);
  const dof = useRef<DepthOfFieldEffect>(null);

  useFrame(({ camera }) => {
    if (!dof.current) return;
    dof.current.target?.copy(focusPoint);
    // The sharp zone widens with distance, so wide views (the entrance, the finale) stay
    // readable while close-ups on a flower still get a soft background
    dof.current.cocMaterial.focusRange = Math.max(6, camera.position.distanceTo(focusPoint) * 0.6);
  });

  return (
    <EffectComposer multisampling={0}>
      <primitive object={sanitize} />
      {!lite && <DepthOfField ref={dof} target={focusPoint} worldFocusRange={6} bokehScale={3} resolutionScale={0.5} />}
      <Bloom mipmapBlur resolutionScale={0.5} luminanceThreshold={0.8} luminanceSmoothing={0.25} intensity={0.9} />
      <BrightnessContrast brightness={0.02} contrast={0.12} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.3} darkness={0.6} />
      <SMAA />
    </EffectComposer>
  );
});

// ---------- Camera ----------

interface CameraRigProps {
  journey: React.MutableRefObject<Journey>;
  count: number;
  progressBar: React.RefObject<HTMLDivElement | null>;
  onStatus: (status: JourneyStatus) => void;
}

const CameraRig: React.FC<CameraRigProps> = ({ journey, count, progressBar, onStatus }) => {
  const { camera, size } = useThree();
  const aspect = size.width / size.height;
  const path = useMemo(() => buildPath(count, aspect), [count, aspect]);
  const lookAt = useRef(new THREE.Vector3(0, 0, -SPACING * 3));
  const target = useMemo(() => new THREE.Vector3(), []);
  const status = useRef<JourneyStatus>({ activeIndex: null, ended: false });
  const lantern = useRef<THREE.PointLight>(null);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const j = journey.current;
    const last = count + 1;

    if (j.playing && j.s < last) {
      j.s = Math.min(last, j.s + dt / legDuration(Math.floor(j.s), count));
    }

    // Smoothly follow the timeline (also makes next/prev/replay jumps glide)
    const goal = stationFromTimeline(j.s, count);
    j.p += (goal - j.p) * (1 - Math.exp(-3.5 * dt));
    if (Math.abs(goal - j.p) < 1e-4) j.p = goal;

    const p = THREE.MathUtils.clamp(j.p, 0, last);
    const t = state.clock.elapsedTime;
    path.curve.getPoint(p / last, camera.position);

    // Gentle floating + a touch of mouse parallax
    camera.position.x += Math.sin(t * 0.3) * 0.15 + state.pointer.x * 0.35;
    camera.position.y += Math.sin(t * 0.4) * 0.1 + state.pointer.y * 0.2;

    const a = Math.floor(p);
    const b = Math.min(a + 1, last);
    const f = THREE.MathUtils.smoothstep(p - a, 0, 1);
    target.lerpVectors(path.targets[a], path.targets[b], f);
    lookAt.current.lerp(target, 1 - Math.exp(-6 * dt));
    camera.lookAt(lookAt.current);
    focusPoint.copy(lookAt.current);

    // A soft light travels with the camera so nearby islands catch some color
    lantern.current?.position.copy(camera.position).add(new THREE.Vector3(0, 1.5, -2));

    if (progressBar.current) {
      progressBar.current.style.width = `${(j.s / last) * 100}%`;
    }

    const nearest = Math.round(p);
    const activeIndex = nearest >= 1 && nearest <= count && Math.abs(p - nearest) < 0.2 ? nearest - 1 : null;
    const ended = p > count + 0.85;
    if (activeIndex !== status.current.activeIndex || ended !== status.current.ended) {
      status.current = { activeIndex, ended };
      onStatus(status.current);
    }
  });

  return <pointLight ref={lantern} color="#ffb8e6" intensity={40} distance={28} decay={2} />;
};

// ---------- One of this year's flowers, growing on its own island ----------

interface FlowerIslandProps {
  index: number;
  count: number;
  flower: FlowerTexture;
  journey: React.MutableRefObject<Journey>;
  lite: boolean;
}

const FlowerIsland: React.FC<FlowerIslandProps> = ({ index, count, flower, journey, lite }) => {
  const placement = useMemo(() => placeFlower(index), [index]);
  const color = PALETTE[index % PALETTE.length];
  const { width, height } = flowerSize(flower.aspect);
  const depth = useMemo(() => 3 + seededRandom(index + 99)() * 1.4, [index]);

  return (
    <FloatingIsland
      seed={index + 1}
      radius={2.5}
      depth={depth}
      position={[placement.position.x, placement.position.y, placement.position.z]}
      color={color}
      grass={lite ? 900 : 4000}
      waterfall={index % 3 === 1}
      bob={0.12}
    >
      <group rotation={[0, placement.rotY, 0]}>
        <GrowingFlower index={index} count={count} flower={flower} journey={journey} color={color} width={width} height={height} />
      </group>
    </FloatingIsland>
  );
};

interface GrowingFlowerProps {
  index: number;
  count: number;
  flower: FlowerTexture;
  journey: React.MutableRefObject<Journey>;
  color: string;
  width: number;
  height: number;
}

const GrowingFlower: React.FC<GrowingFlowerProps> = ({ index, count, flower, journey, color, width, height }) => {
  const stem = useRef<THREE.Group>(null);
  const seed = useRef<THREE.Mesh>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: uvVertex,
        fragmentShader: flowerFragment,
        uniforms: {
          uMap: { value: flower.texture },
          uBloom: { value: 0 },
          uFocus: { value: 0 },
          uOpacity: { value: 1 },
          uTime: { value: 0 },
          uSeed: { value: index * 7.31 },
          uRim: { value: new THREE.Color(color).multiplyScalar(1.4) },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [flower, index, color],
  );

  const depthMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: uvVertex,
        fragmentShader: flowerDepthFragment,
        uniforms: material.uniforms, // shared, so growth stays in sync
        colorWrite: false,
      }),
    [material],
  );

  const halo = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: uvVertex,
        fragmentShader: glowFragment,
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [color],
  );

  const seedGlow = useMemo(() => {
    const m = halo.clone();
    m.uniforms.uColor.value = new THREE.Color(color);
    m.uniforms.uOpacity.value = 1;
    return m;
  }, [halo, color]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    const p = journey.current.p;
    const station = index + 1;
    const u = material.uniforms;

    // Grows when the camera arrives and stays open behind you;
    // rewinding the journey closes it again.
    const bloomGoal = p > station - 0.45 || p > count + 0.5 ? 1 : 0;
    u.uBloom.value += (bloomGoal - u.uBloom.value) * (1 - Math.exp(-(bloomGoal ? 1.1 : 3) * dt));
    u.uFocus.value = 1 - THREE.MathUtils.clamp(Math.abs(p - station) * 2, 0, 1);
    u.uTime.value = t;
    halo.uniforms.uOpacity.value = u.uBloom.value * (0.25 + 0.35 * u.uFocus.value);

    if (stem.current) {
      // Rises a little out of the ground as it grows, then sways in the wind
      const grow = u.uBloom.value;
      stem.current.scale.setScalar(0.75 + 0.25 * grow);
      stem.current.rotation.z = Math.sin(t * 0.5 + index * 1.7) * 0.025 * grow;
    }

    if (seed.current) {
      const unopened = 1 - u.uBloom.value;
      seedGlow.uniforms.uOpacity.value = unopened;
      seed.current.scale.setScalar(0.9 + Math.sin(t * 2 + index) * 0.12);
      seed.current.visible = unopened > 0.01;
    }
  });

  return (
    <>
      {/* The flower pivots at its base so it grows and sways from the ground */}
      <group ref={stem} position={[0, 0.05, 0.1]}>
        <mesh material={halo} position={[0, height * 0.55, -0.15]}>
          <planeGeometry args={[width * 1.4, height * 1.3]} />
        </mesh>
        <mesh material={depthMaterial} position={[0, height / 2, 0]}>
          <planeGeometry args={[width, height]} />
        </mesh>
        <mesh material={material} position={[0, height / 2, 0]}>
          <planeGeometry args={[width, height]} />
        </mesh>
      </group>
      <mesh ref={seed} material={seedGlow} position={[0, 0.45, 0.3]}>
        <planeGeometry args={[1.4, 1.4]} />
      </mesh>
      <FlowerMist
        width={width}
        height={height}
        color={color}
        accent={PALETTE[(index + 3) % PALETTE.length]}
        seed={index + 1}
        bloom={material.uniforms.uBloom}
      />
    </>
  );
};

// ---------- Smaller islands that fill the garden around the path ----------

const FillerIslands: React.FC<{ count: number; gardenLength: number; lite: boolean }> = ({ count, gardenLength, lite }) => {
  const islands = useMemo(() => {
    const rnd = seededRandom(7);
    return Array.from({ length: count }, (_, k) => {
      const side = k % 2 === 0 ? -1 : 1;
      const radius = 0.7 + rnd() * 1.7;
      return {
        seed: 500 + k,
        radius,
        depth: radius * (1.2 + rnd() * 0.8),
        position: [side * (8 + rnd() * 14), -6 + rnd() * 13, 8 - rnd() * (gardenLength + 10)] as [number, number, number],
        color: PALETTE[Math.floor(rnd() * PALETTE.length)],
        grass: Math.round((lite ? 90 : 360) * radius * radius),
        waterfall: rnd() < 0.3,
      };
    });
  }, [count, gardenLength, lite]);

  return (
    <>
      {islands.map((island) => (
        <FloatingIsland key={island.seed} {...island} bob={0.3} />
      ))}
    </>
  );
};

// ---------- Last year's flowers, floating far away like constellations ----------

interface ConstellationProps {
  index: number;
  total: number;
  flower: FlowerTexture;
  gardenLength: number;
}

const Constellation: React.FC<ConstellationProps> = ({ index, total, flower, gardenLength }) => {
  const ref = useRef<THREE.Group>(null);

  const { position, rotY, size } = useMemo(() => {
    const side = index % 2 === 0 ? -1 : 1;
    const x = side * (26 + ((index * 37) % 16));
    const y = 2 + ((index * 53) % 22);
    const z = 10 - (index / total) * (gardenLength + 30);
    const scale = 1.2 + ((index * 19) % 3) * 0.25;
    const s = flowerSize(flower.aspect);
    return {
      position: new THREE.Vector3(x, y, z),
      rotY: side * 0.6,
      size: { width: s.width * scale, height: s.height * scale },
    };
  }, [index, total, gardenLength, flower.aspect]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: uvVertex,
        fragmentShader: flowerFragment,
        uniforms: {
          uMap: { value: flower.texture },
          uBloom: { value: 1 },
          uFocus: { value: 0 },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uSeed: { value: 100 + index * 3.7 },
          uRim: { value: new THREE.Color('#ffffff') },
        },
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    [flower, index],
  );

  useFrame((state, rawDelta) => {
    const u = material.uniforms;
    const t = state.clock.elapsedTime;
    u.uTime.value = t;
    // Fade in once loaded, then twinkle softly
    const goal = 0.5 + Math.sin(t * 0.5 + index) * 0.12;
    u.uOpacity.value += (goal - u.uOpacity.value) * (1 - Math.exp(-0.8 * Math.min(rawDelta, 0.1)));
    if (ref.current) {
      ref.current.position.y = position.y + Math.sin(t * 0.2 + index) * 0.5;
      ref.current.rotation.z = Math.sin(t * 0.1 + index) * 0.08;
    }
  });

  return (
    <group ref={ref} position={position} rotation={[0, rotY, 0]}>
      <mesh material={material}>
        <planeGeometry args={[size.width, size.height]} />
      </mesh>
    </group>
  );
};

export default GardenScene;
