import { memo, useCallback, useState, type CSSProperties } from 'react';
import { Heart, Images, Play, Undo2, X } from 'lucide-react';
import { feedPhotoAsset, imageId, photoAsset, wishedByStudio, type NailImage } from './data';
import { VISION_VOCAB, type ClusterCard, type RatedAction, type VisionVocab } from './recommend';
import type { CardRating } from './swipe';
import { Photo } from './ui';

function pulseOpinion(button: HTMLButtonElement, positive: boolean) {
  const icon = button.querySelector('svg');
  if (!icon || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof icon.animate !== 'function') return;
  icon.getAnimations().forEach(animation => animation.cancel());
  icon.animate(
    positive
      ? [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.42 }, { transform: 'scale(1)' }]
      : [{ transform: 'scale(1)' }, { transform: 'scale(.86)', offset: 0.45 }, { transform: 'scale(1)' }],
    { duration: positive ? 190 : 150, easing: 'cubic-bezier(.22, .88, .34, 1)' },
  );
}

function FeedPhoto({ image, alt, active, source, onSettled }: {
  image: NailImage; alt: string; active: boolean; source: string;
  onSettled: (source: string, state: 'loaded' | 'failed') => void;
}) {
  const [original, setOriginal] = useState(false);
  const full = photoAsset(image);
  const selected = original ? full : source;
  const settled = useCallback((state: 'loaded' | 'failed') => {
    if (state === 'failed' && selected !== full) {
      setOriginal(true);
      return;
    }
    onSettled(source, state);
  }, [full, onSettled, selected, source]);

  return <Photo key={selected} image={image} src={selected} alt={alt} eager predecode
    priority={active ? 'high' : 'low'} onSettled={settled} />;
}

export const FeedCard = memo(function FeedCard({ card, position, rating, vocab = VISION_VOCAB, style, dragging, stamp, onOpen, onRate,
  onStepBack, canStepBack, matchReason, catalogReady, loadPhoto, onPhotoSettled }: {
  card: ClusterCard; position: -1 | 0 | 1 | 'buffer'; rating: CardRating; vocab?: VisionVocab; style?: CSSProperties; dragging?: boolean;
  stamp?: { action: RatedAction; cancel: boolean; opacity: number }; onOpen?: () => void;
  onRate?: (action: RatedAction) => void; onStepBack?: () => void; canStepBack?: boolean;
  matchReason?: string;
  catalogReady: boolean; loadPhoto: boolean; onPhotoSettled: (source: string, state: 'loaded' | 'failed') => void;
}) {
  const { nail, vision } = card;
  const active = position === 0;
  const buffered = position === 'buffer';
  const source = feedPhotoAsset(card.image);
  const tags = vision ? [
    vocab.colors[vision.pc], vocab.luster[vision.lf[0]], vocab.shape[vision.ns],
    ...vision.cr.slice(0, 1).map(index => vocab.craft[index]),
  ] : [nail.taxonomy.styles[0], nail.taxonomy.shapes[0], nail.taxonomy.moods[0]];
  return <article className={buffered ? 'swipe-photo-buffer' : 'swipe-card'} data-position={position} data-cluster={card.clusterKey}
    data-photo={imageId(card.image)} data-rating={rating} data-dragging={dragging || undefined}
    style={style} aria-hidden={!active || undefined}>
    <div className="swipe-media">
      <button type="button" className="swipe-picture" aria-label={`查看原帖，${nail.title}`}
        disabled={!active} tabIndex={active ? undefined : -1} onClick={onOpen}>
        {(active || loadPhoto) && <FeedPhoto key={source} image={card.image} source={source} alt={active ? nail.title : ''}
          active={active} onSettled={onPhotoSettled} />}
      </button>
      {!buffered && (nail.sourceType === 'video_cover' ? <span className="image-count swipe-image-count"><Play size={12} /> 视频封面</span>
        : catalogReady && nail.images.length > 1 && <span className="image-count swipe-image-count mono">
          <Images size={13} /> {nail.images.findIndex(image => imageId(image) === imageId(card.image)) + 1}/{nail.images.length}
        </span>)}
      {rating !== 'neutral' && !stamp && <span className={`swipe-rating is-${rating}`}>
        {rating === 'like' ? <><Heart size={13} fill="currentColor" /> 已喜欢</> : <><X size={14} /> 不喜欢</>}
      </span>}
      {stamp && <div className={`swipe-stamp is-${stamp.action}`}
        style={{ opacity: stamp.opacity, transform: `scale(${0.92 + stamp.opacity * 0.08})` }} aria-hidden="true">
        {stamp.action === 'like' ? <Heart size={19} fill={stamp.cancel ? 'none' : 'currentColor'} /> : <X size={21} />}
        {stamp.cancel ? `取消${stamp.action === 'like' ? '喜欢' : '不喜欢'}` : stamp.action === 'like' ? '喜欢' : '不喜欢'}
      </div>}
    </div>
    {!buffered && <div className="swipe-caption">
      <div className="swipe-caption-copy">
        {active ? <h2><button type="button" onClick={onOpen}>{nail.title}</button></h2> : <h2>{nail.title}</h2>}
        {vision?.cap && <p>{vision.cap}</p>}
        {(matchReason || tags.some(Boolean) || wishedByStudio(nail, card.image)) && <div className="swipe-tags">
          {matchReason && <span className="swipe-reason-pill">{matchReason}</span>}
          {wishedByStudio(nail, card.image) && <span className="studio-pick">馆主推荐</span>}
          {[...new Set(tags.filter(Boolean))].map(tag => <span key={tag}>{tag}</span>)}
        </div>}
      </div>
      {active && <div className="swipe-opinions">
        {onStepBack && <button type="button" className="icon-button swipe-back" aria-label="上一张" title="上一张"
          disabled={!canStepBack} onClick={onStepBack}><Undo2 size={16} /></button>}
        <button type="button" className="icon-button swipe-dislike" aria-label="不喜欢" title="不喜欢"
          aria-pressed={rating === 'dislike'} onClick={event => {
            pulseOpinion(event.currentTarget, false);
            onRate?.('dislike');
          }}><X size={17} /></button>
        <button type="button" className="icon-button swipe-like" aria-label="喜欢" title="喜欢" aria-pressed={rating === 'like'}
          onClick={event => {
            pulseOpinion(event.currentTarget, rating !== 'like');
            onRate?.('like');
          }}><Heart size={20} fill={rating === 'like' ? 'currentColor' : 'none'} /></button>
      </div>}
    </div>}
  </article>;
});
