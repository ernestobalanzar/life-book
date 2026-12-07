import * as THREE from 'three';
import { GARDEN_CONFIG } from '../../config/garden';

// The journey is a list of camera "stations":
//   0          -> the entrance of the garden
//   1..N       -> in front of flower 1..N
//   N + 1      -> the finale, pulled back over the whole garden
// `s` is the timeline (one unit per leg). Each leg travels for its first part,
// then rests at the next station. `p` is the smoothed station position the
// camera actually renders at (2.5 = halfway between stations 2 and 3).
export interface Journey {
  s: number;
  p: number;
  playing: boolean;
}

export const SPACING = 9;
// Tallest a flower stands on its island; wide drawings are scaled to fit FLOWER_WIDTH instead
export const FLOWER_HEIGHT = 3.4;
export const FLOWER_WIDTH = 3.6;
// Where the camera aims, above the island's ground
const AIM_HEIGHT = 1.35;

const FLOWER_TRAVEL = 0.35;
const FINALE_TRAVEL = 0.9;

export const legDuration = (leg: number, count: number) =>
  leg >= count ? GARDEN_CONFIG.finaleSeconds : GARDEN_CONFIG.secondsPerFlower;

const legTravel = (leg: number, count: number) => (leg >= count ? FINALE_TRAVEL : FLOWER_TRAVEL);

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Station the timeline is heading to (or resting at)
export const stationFromTimeline = (s: number, count: number) => {
  const leg = Math.min(Math.floor(s), count);
  const f = s - leg;
  if (s >= count + 1) return count + 1;
  return leg + easeInOut(Math.min(1, f / legTravel(leg, count)));
};

// Timeline value that has just arrived at `station`
export const timelineForStation = (station: number, count: number) =>
  station <= 0 ? 0 : station - 1 + legTravel(station - 1, count);

export interface FlowerPlacement {
  position: THREE.Vector3; // ground point on top of the island
  rotY: number;
  side: number;
}

export const placeFlower = (i: number): FlowerPlacement => {
  const side = i % 2 === 0 ? -1 : 1;
  const x = side * (2.2 + Math.sin(i * 2.1) * 0.6);
  const y = Math.sin(i * 1.3) * 1.2;
  const z = -(i + 1) * SPACING;
  return { position: new THREE.Vector3(x, y, z), rotY: -side * 0.3, side };
};

export interface JourneyPath {
  curve: THREE.CatmullRomCurve3;
  targets: THREE.Vector3[];
}

// Builds the camera path. On narrow (portrait) screens the camera stands further
// back so each drawing still fits the width.
export const buildPath = (count: number, aspect: number): JourneyPath => {
  const viewDistance = THREE.MathUtils.clamp(6.4 * Math.max(1, 0.8 / aspect), 6.4, 13);
  const stations: THREE.Vector3[] = [new THREE.Vector3(0, 2.5, 12)];
  const targets: THREE.Vector3[] = [new THREE.Vector3(0, 0, -SPACING * 3)];

  for (let i = 0; i < count; i++) {
    const { position, rotY } = placeFlower(i);
    const normal = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));
    const aim = position.clone().setY(position.y + AIM_HEIGHT);
    stations.push(aim.clone().addScaledVector(normal, viewDistance).setY(aim.y + 0.9));
    targets.push(aim);
  }

  // Finale: rise up and back to see the whole garden glowing ahead
  stations.push(new THREE.Vector3(0, 16, 30 + viewDistance));
  targets.push(new THREE.Vector3(0, -4, -count * SPACING * 0.35));

  return { curve: new THREE.CatmullRomCurve3(stations, false, 'centripetal'), targets };
};
