import * as THREE from 'three';

export interface FlowerTexture {
  texture: THREE.Texture;
  aspect: number; // width / height
}

// The drawings are ~1400x1980; uploading them at full size would use hundreds of MB
// of GPU memory, so each one is downscaled on a canvas before becoming a texture.
const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });

export const loadFlowerTexture = async (src: string, maxHeight: number): Promise<FlowerTexture> => {
  const img = await loadImage(src);
  const scale = Math.min(1, maxHeight / img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height };
};

// Loads textures with limited concurrency, reporting progress as each one finishes.
// Failed images resolve to null so one bad file never blocks the garden.
export const loadFlowerTextures = async (
  srcs: string[],
  maxHeight: number,
  onProgress?: (loaded: number, total: number) => void,
  concurrency = 4,
): Promise<(FlowerTexture | null)[]> => {
  const results: (FlowerTexture | null)[] = new Array(srcs.length).fill(null);
  let next = 0;
  let loaded = 0;

  const worker = async () => {
    while (next < srcs.length) {
      const i = next++;
      try {
        results[i] = await loadFlowerTexture(srcs[i], maxHeight);
      } catch (err) {
        console.warn(err);
      }
      onProgress?.(++loaded, srcs.length);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, srcs.length) }, worker));
  return results;
};
