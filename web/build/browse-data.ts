import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { noteDetailsData, type Library, type NoteDetails } from '../src/data';

export function browseData(): Plugin {
  let publicDir: string;
  return {
    name: 'yike-browse-data',
    apply: 'build',
    enforce: 'post',
    configResolved: config => { publicDir = config.publicDir; },
    generateBundle(_options, bundle) {
      const publicData = (name: string) => readFileSync(join(publicDir, 'data', `${name}.json`), 'utf8');
      const libraryText = publicData('nails');
      const catalogText = publicData('taxonomy');
      let visionText = '';
      try {
        visionText = publicData('vision');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      const revision = createHash('sha256').update(libraryText).update(catalogText).update(visionText).digest('hex').slice(0, 16);
      const library = JSON.parse(libraryText) as Library;
      const notes = new Map<string, Record<string, NoteDetails>>();
      const search: Record<string, string> = Object.create(null);
      const items = library.items.map(nail => {
        const { noteText, authorName, sourceUrl, createdAt, updatedAt, xhsNoteId, ...index } = nail;
        const path = noteDetailsData(nail.id, revision);
        const shard = notes.get(path) ?? Object.create(null) as Record<string, NoteDetails>;
        shard[nail.id] = { noteText, authorName, sourceUrl, createdAt, updatedAt, xhsNoteId };
        notes.set(path, shard);
        if (noteText) search[nail.id] = noteText;
        return index;
      });
      const emitJson = (name: string, data: unknown) => this.emitFile({
        type: 'asset', fileName: `data/${name}.json`, source: JSON.stringify(data),
      });
      emitJson('nails-index', { ...library, items });
      emitJson('nails-search', search);
      emitJson('meta', { revision, updatedAt: library.updatedAt });
      for (const [path, shard] of notes) emitJson(path, shard);
      const files = ['./', ...Object.keys(bundle).filter(file => /\.(?:css|js)$/.test(file)).map(file => `./${file}`)];
      const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const shell = createHash('sha256').update(revision).update(JSON.stringify(files)).update(worker).digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker
        .replace('__SHELL_REVISION__', shell)
        .replace('__SHELL_FILES__', JSON.stringify(files)) });
    },
  };
}
