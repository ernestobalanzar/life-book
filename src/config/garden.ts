// ============================================
// COSMIC GARDEN - CUSTOMIZE HERE
// ============================================

export interface GardenFlower {
  id: number;
  src: string;
  // Optional line shown while the camera visits this flower
  message?: string;
}

export const GARDEN_CONFIG = {
  // How long the journey spends on each flower (travel + pause), in seconds
  secondsPerFlower: 8,

  // How long the final pull-back over the whole garden takes, in seconds
  finaleSeconds: 9,

  // Background music (reusing last year's song for now)
  musicPath: '/Bhavantu.mp3',

  welcome: {
    title: 'Happy Birthday, Valentina!',
    subtitle: 'The Cosmic Garden',
    dedication:
      'Every flower you drew became a small universe. This year, they grew into a garden among the stars. Come walk through it.',
  },

  end: {
    title: 'Your garden keeps growing',
    subtitle: 'Happy Birthday, Valentina 🌸',
    replayButton: 'Walk the garden again',
  },
};

// The flowers the journey visits, in order. Paths are relative to public/garden/cutouts
// (transparent cutouts of the drawings in public/garden and public/flowers).
// - This year's drawings: '12 B' is left out (same drawing as '12 A'), as are files that were
//   exact copies of last year's flowers.
// - 'repeats/' are six of last year's flowers returning, spread through the journey.
const JOURNEY = [
  'Flower-1.webp',
  '1.webp',
  'Flower 6.webp',
  'Flower-7.webp',
  'repeats/flower_15.webp',
  '2.webp',
  'Flower-1B.webp',
  '3.webp',
  'Flower 7.webp',
  'repeats/flower_1.webp',
  'Flower-2.webp',
  '4.webp',
  'Flower-6.webp',
  '3B.webp',
  'repeats/flower_32.webp',
  'Flower-3.webp',
  '4-B.webp',
  'Flower-2B.webp',
  '7.webp',
  'Flower-4.webp',
  'repeats/flower_16.webp',
  '7-A.webp',
  'Flower-3 (1)B.webp',
  '8.webp',
  'Flower-8.webp',
  'repeats/flower_28.webp',
  '9.webp',
  'Flower-9.webp',
  '9-A.webp',
  'Flower-10.webp',
  'repeats/flower_34.webp',
  '11-A.webp',
  '12 A.webp',
];

// Optional messages, keyed by the same path, e.g. 'Flower-1.webp': 'The first one of the year'
const MESSAGES: Record<string, string> = {};

export const gardenFlowers: GardenFlower[] = JOURNEY.map((file, i) => ({
  id: i + 1,
  src: `/garden/cutouts/${file.split('/').map(encodeURIComponent).join('/')}`,
  message: MESSAGES[file],
}));

// The rest of last year's flowers shine in the distance like constellations
const RETURNING = new Set(JOURNEY.filter((f) => f.startsWith('repeats/')).map((f) => f.replace('repeats/', '')));
export const constellationFlowers: string[] = Array.from({ length: 34 }, (_, i) => `flower_${i + 1}.webp`)
  .filter((f) => !RETURNING.has(f))
  .map((f) => `/garden/cutouts/last-year/${f}`);
