import * as THREE from 'three';

// Island rock: three's standard (lit, fogged) material with procedural detail added per pixel:
// soil-to-bedrock strata, moss on upward faces, darker crevices and underside, fine bump
// detail, glowing crystal veins in the island's color, and a soft violet rim light.

const rockNoise = /* glsl */ `
  varying vec3 vRockPos;
  varying vec3 vRockNormal;
  uniform vec3 uVein;
  uniform float uDepth;
  uniform float uSeed;
  uniform float uScale;

  float rHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float rNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(rHash(i), rHash(i + vec3(1, 0, 0)), f.x), mix(rHash(i + vec3(0, 1, 0)), rHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(rHash(i + vec3(0, 0, 1)), rHash(i + vec3(1, 0, 1)), f.x), mix(rHash(i + vec3(0, 1, 1)), rHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float rFbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * rNoise(p);
      p *= 2.07;
      a *= 0.5;
    }
    return v;
  }
`;

export const makeRockMaterial = (veinColor: string, depth: number, radius: number, seed: number) => {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const uniforms = {
    uVein: { value: new THREE.Color(veinColor) },
    uDepth: { value: depth },
    uSeed: { value: (seed % 97) * 1.37 },
    uScale: { value: 2.5 / radius },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockPos = position;\nvRockNormal = normal;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${rockNoise}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 rp = vRockPos * uScale + uSeed;
        float n1 = rFbm(rp * 0.8);
        float n2 = rFbm(rp * 3.2 + 7.0);
        float depthT = clamp(-vRockPos.y / uDepth, 0.0, 1.0);

        // Soil near the top, cool bedrock below, with warped strata bands
        float strata = sin(vRockPos.y * 6.0 * uScale + n1 * 5.0);
        vec3 soil = vec3(0.17, 0.09, 0.13);
        vec3 bedrock = vec3(0.10, 0.09, 0.20);
        vec3 band = vec3(0.28, 0.20, 0.40);
        vec3 rockCol = mix(soil, bedrock, smoothstep(0.03, 0.4, depthT));
        rockCol = mix(rockCol, band, smoothstep(0.55, 0.95, strata) * 0.55);
        rockCol *= 0.7 + 0.6 * n2;

        // Moss on upward-facing rock near the top
        float moss = smoothstep(0.3, 0.75, vRockNormal.y + (n2 - 0.5) * 0.5) * (1.0 - smoothstep(0.0, 0.3, depthT));
        rockCol = mix(rockCol, vec3(0.05, 0.26, 0.19) * (0.8 + 0.6 * n1), moss);

        // Ambient occlusion: darker underneath and in crevices
        float cavity = smoothstep(0.25, 0.65, n2);
        rockCol *= mix(1.0, 0.5, depthT) * (0.55 + 0.45 * cavity);

        diffuseColor.rgb = rockCol;
        `,
      )
      .replace(
        '#include <normal_fragment_begin>',
        /* glsl */ `
        #include <normal_fragment_begin>
        {
          // Bump detail from the rock noise (guarded so tiny far-away triangles can't produce NaN)
          float h = (n2 * 0.75 + strata * 0.08) * 0.05;
          vec3 sx = dFdx(-vViewPosition);
          vec3 sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal);
          vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          vec3 bumped = abs(det) * normal - grad;
          float len = length(bumped);
          if (len > 1e-6 && abs(det) > 1e-12) normal = bumped / len;
        }
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        {
          // Thin glowing crystal veins running through the underside
          float ridge = 1.0 - abs(rFbm(rp * 2.4 + 11.0) * 2.0 - 1.0);
          float vein = pow(smoothstep(0.955, 0.995, ridge), 3.0) * smoothstep(0.1, 0.45, depthT);
          totalEmissiveRadiance += uVein * vein * 1.0;

          // Soft violet rim light so islands separate from the sky
          float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += vec3(0.32, 0.22, 0.62) * pow(1.0 - facing, 3.0) * 0.45;
        }
        `,
      );
  };
  // All islands share one compiled program; only the uniforms differ
  material.customProgramCacheKey = () => 'garden-rock';
  return material;
};
