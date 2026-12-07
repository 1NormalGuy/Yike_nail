import type { CSSProperties, HTMLAttributes } from 'react';
import { Heart, Images, X } from 'lucide-react';
import { imageId } from './data';
import { VISION_VOCAB, type ClusterCard, type RatedAction, type VisionVocab } from './recommend';
import type { CardRating } from './swipe';
import { Photo, SourceLink } from './ui';

export function FeedCard({ card, position, rating, vocab = VISION_VOCAB, style, dragging, stamp, surface, onOpen,
  catalogReady, loadPhoto, onPhotoSettled }: {
  card: ClusterCard; position: -1 | 0 | 1; rating: CardRating; vocab?: VisionVocab; style?: CSSProperties; dragging?: boolean;
  stamp?: { action: RatedAction; cancel: boolean; opacity: number }; surface?: HTMLAttributes<HTMLButtonElement>; onOpen?: () => void;
  catalogReady: boolean; loadPhoto: boolean; onPhotoSettled?: () => void;
}) {
  const { nail, vision } = card;
  const active = position === 0;
  const ratingText = rating === 'like' ? '已喜欢' : rating === 'dislike' ? '不喜欢' : '未评价';
  const tags = vision ? [
    vocab.colors[vision.pc], vocab.luster[vision.lf[0]], vocab.shape[vision.ns],
    ...vision.cr.slice(0, 1).map(index => vocab.craft[index]),
  ] : [nail.taxonomy.styles[0], nail.taxonomy.shapes[0], nail.taxonomy.moods[0]];
  return <article className="swipe-card" data-position={position} data-cluster={card.clusterKey}
    data-photo={imageId(card.image)} data-rating={rating} data-dragging={dragging || undefined}
    style={style} aria-hidden={!active || undefined}>
    <div className="swipe-media">
      <button type="button" className="swipe-picture" aria-label={`查看原帖，${nail.title}`}
        disabled={!active} tabIndex={active ? undefined : -1} {...surface}>
        {(active || loadPhoto) && <Photo key={card.image.src} image={card.image} alt={active ? nail.title : ''}
          eager predecode priority={position >= 0 ? 'high' : 'low'} onSettled={onPhotoSettled} />}
      </button>
      <span className={`swipe-rating is-${rating}`} aria-hidden={Boolean(stamp) || undefined} hidden={Boolean(stamp)}>
        {rating === 'like' && <Heart size={13} fill="currentColor" />}
        {rating === 'dislike' && <X size={14} />}
        {ratingText}
      </span>
      {stamp && <div className={`swipe-stamp is-${stamp.action}`} style={{ opacity: stamp.opacity }} aria-hidden="true">
        {stamp.action === 'like' ? <Heart size={19} fill={stamp.cancel ? 'none' : 'currentColor'} /> : <X size={21} />}
        {stamp.cancel ? `取消${stamp.action === 'like' ? '喜欢' : '不喜欢'}` : stamp.action === 'like' ? '喜欢' : '不喜欢'}
      </div>}
      {active && <div className="swipe-source">
        <button type="button" className="button" onClick={onOpen}>
          <Images size={15} /> {catalogReady ? `原帖 ${nail.images.length} 图` : '原帖'}
        </button>
        <SourceLink href={nail.sourceUrl} iconOnly />
      </div>}
    </div>
    <div className="swipe-caption">
      {active ? <h2><button type="button" onClick={onOpen}>{nail.title}</button></h2> : <h2>{nail.title}</h2>}
      {vision?.cap && <p>{vision.cap}</p>}
      {tags.some(Boolean) && <div className="swipe-tags">{[...new Set(tags.filter(Boolean))].map(tag => <span key={tag}>{tag}</span>)}</div>}
    </div>
  </article>;
}
