import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizePath, type Plugin } from 'vite';
import { noteDetailsData, type Library, type NoteDetails } from '../src/data';
import { catalogRevision } from './catalog-revision';
import { FEED_PREVIEW_VERSION } from './feed-previews';

export function browseData(): Plugin {
  let publicDir: string;
  let configRoot: string;
  return {
    name: 'yike-browse-data',
    apply: 'build',
    enforce: 'post',
    configResolved: config => {
      publicDir = config.publicDir;
      configRoot = `${normalizePath(join(config.root, 'src'))}/`;
    },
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
      const revision = catalogRevision(libraryText, catalogText, visionText);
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
      emitJson('nails-index', { ...library, revision, feedPreviewVersion: FEED_PREVIEW_VERSION, items });
      emitJson('nails-search', search);
      emitJson('meta', { revision, updatedAt: library.updatedAt });
      for (const [path, shard] of notes) emitJson(path, shard);
      const chunks = Object.values(bundle).filter(item => item.type === 'chunk');
      type Chunk = typeof chunks[number];
      function assets(roots: Chunk[]) {
        const seen = new Set<string>();
        const ordered = new Set<string>();
        function visit(chunk: Chunk) {
          if (seen.has(chunk.fileName)) return;
          seen.add(chunk.fileName);
          ordered.add(`./${chunk.fileName}`);
          for (const css of chunk.viteMetadata?.importedCss ?? []) ordered.add(`./${css}`);
          for (const dependency of chunk.imports) {
            const asset = bundle[dependency];
            if (asset?.type === 'chunk') visit(asset);
          }
        }
        roots.forEach(visit);
        return [...ordered].sort();
      }
      const entries = chunks.filter(chunk => chunk.isEntry);
      const files = assets(entries);
      const optional = assets(chunks.filter(chunk => chunk.isDynamicEntry && chunk.facadeModuleId?.startsWith(configRoot)))
        .filter(file => !files.includes(file));
      const scripts = entries.map(chunk => `./${chunk.fileName}`).sort();
      const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const shell = createHash('sha256').update(revision).update(JSON.stringify([scripts, files, optional])).update(worker).digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker
        .replace('__SHELL_REVISION__', shell)
        .replace('__SHELL_SCRIPTS__', JSON.stringify(scripts))
        .replace('__OPTIONAL_FILES__', JSON.stringify(optional))
        .replace('__SHELL_FILES__', JSON.stringify(files)) });
    },
  };
}
