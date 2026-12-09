import { createHash } from 'node:crypto';

export function catalogRevision(library: string, taxonomy: string, vision: string) {
  return createHash('sha256').update('yike-browse-index-v2\0')
    .update(library).update(taxonomy).update(vision).digest('hex').slice(0, 16);
}
