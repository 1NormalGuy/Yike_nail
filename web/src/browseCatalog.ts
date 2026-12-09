import { feedPreviewPath, readData, readOptionalData, type Catalog, type DataMeta, type Library } from './data';
import type { VisionIndex } from './recommend';

interface CatalogRequest {
  signal: AbortSignal;
  priority?: RequestPriority;
  bakedRevision?: string;
  existingCatalog?: Catalog;
}

export interface BrowseCatalog {
  library: Library;
  catalog: Catalog;
  revision?: string;
  vision?: VisionIndex;
}

export function requestBrowseCatalog({ signal, priority, bakedRevision, existingCatalog }: CatalogRequest) {
  const versioned = import.meta.env.PROD && !__STUDIO__;

  async function load(revision?: string, allowLegacy = false): Promise<BrowseCatalog> {
    const [library, catalog, vision] = await Promise.all([
      readData<Library & { revision?: string }>(revision ? 'nails-index' : 'nails', signal, priority, revision),
      !revision && existingCatalog ? existingCatalog : readData<Catalog>('taxonomy', signal, priority, revision),
      revision || !existingCatalog || __STUDIO__
        ? readOptionalData<VisionIndex>('vision', signal, priority, revision).catch(() => undefined) : undefined,
    ]);
    if (revision && library.revision !== revision && !(allowLegacy && library.revision === undefined)) {
      throw new Error('灵感库版本不一致');
    }
    const previewVersion = library.feedPreviewVersion;
    if (previewVersion) {
      for (const item of library.items) {
        for (const image of item.images) image.feedSrc = feedPreviewPath(image.src, previewVersion);
      }
    }
    return { library, catalog, revision, vision };
  }

  if (!versioned) return { initial: load(), updated: Promise.resolve(undefined) };

  // The shell and data ship together. The version probe can refresh a cached shell's
  // snapshot without making its first results wait for another network round trip.
  const baked = bakedRevision ? load(bakedRevision) : undefined;
  const meta = readOptionalData<DataMeta>('meta', signal, priority).catch(() => undefined);
  const initial = baked ? baked.catch(async error => {
    const fresh = (await meta)?.revision;
    if (!fresh || fresh === bakedRevision) throw error;
    return load(fresh, true);
  }) : meta.then(current => load(current?.revision, true));
  const updated = Promise.all([initial, meta]).then(([current, latest]) => {
    if (latest?.revision && latest.revision !== current.revision && !signal.aborted) return load(latest.revision, true);
    return undefined;
  }).catch(() => undefined);

  return { initial, updated };
}
