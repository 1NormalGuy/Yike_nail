import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { Plugin } from 'vite';
import { feedPreviewPath, type Library } from '../src/data';

export const FEED_PREVIEW_VERSION = 'v1';
const targetBytes = 24 * 1024;
export function withFeedPreviews(library: Library, publicDir: string): Library {
  return { ...library, items: library.items.map(nail => ({ ...nail, images: nail.images.map(image => {
    const feedSrc = feedPreviewPath(image.src, FEED_PREVIEW_VERSION);
    return feedSrc && existsSync(join(publicDir, image.src)) ? { ...image, feedSrc } : image;
  }) })) };
}

async function encodePreview(original: Buffer) {
  if (original.byteLength <= targetBytes) return original;
  const render = (edge: number, quality: number) => sharp(original)
    .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 3 }).toBuffer();
  const preview = await render(640, 62);
  if (preview.byteLength <= targetBytes) return preview;
  const compact = await render(512, 54);
  return [preview, compact, original].sort((a, b) => a.byteLength - b.byteLength)[0];
}

export function feedPreviews(): Plugin {
  let publicDir: string;
  return {
    name: 'yike-feed-previews',
    apply: 'build',
    configResolved: config => { publicDir = config.publicDir; },
    async writeBundle({ dir }) {
      if (!dir || !existsSync(join(publicDir, 'data/nails.json'))) return;
      const library = JSON.parse(await readFile(join(publicDir, 'data/nails.json'), 'utf8')) as Library;
      const previews = new Map<string, string>();
      for (const nail of withFeedPreviews(library, publicDir).items) {
        for (const image of nail.images) if (image.feedSrc) previews.set(image.feedSrc, image.src);
      }
      const files = [...previews];
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(8, availableParallelism(), files.length) }, async () => {
        while (next < files.length) {
          const [output, input] = files[next++];
          const destination = join(dir, output);
          const original = await readFile(join(publicDir, input));
          const preview = await encodePreview(original);
          await mkdir(dirname(destination), { recursive: true });
          await writeFile(destination, preview);
        }
      }));
    },
  };
}
