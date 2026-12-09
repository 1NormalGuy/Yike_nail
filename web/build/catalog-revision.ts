import { createHash } from 'node:crypto';
import { FEED_PREVIEW_VERSION } from './feed-previews';

export function catalogRevision(library: string, taxonomy: string, vision: string) {
  return createHash('sha256').update(`yike-browse-index-v3:${FEED_PREVIEW_VERSION}\0`)
    .update(library).update(taxonomy).update(vision).digest('hex').slice(0, 16);
}
