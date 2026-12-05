import { useId, useLayoutEffect, useRef, useState } from 'react';
import { dimensions, imageId, wishedByStudio, wishKey, type Nail, type NailImage, type NailSelection } from './data';
import { Photo, SourceLink, WishButton } from './ui';

export function FeedCard({ entry, picture, wishes, onPicture, onWish }: {
  entry: NailSelection; picture: number; wishes: Set<string>;
  onPicture: (index: number) => void; onWish: (nail: Nail, image: NailImage) => void;
}) {
  const { nail, images } = entry;
  const image = images[picture];
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const track = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const currentPicture = useRef(picture);
  currentPicture.current = picture;
  const locked = wishedByStudio(nail, image);
  const wished = locked || wishes.has(wishKey(nail, image));
  const tags = [...new Set([...dimensions.flatMap(key => nail.taxonomy[key]), ...(nail.siteTags ?? [])])];

  function updateProgress(left: number, width: number) {
    if (progress.current && width) {
      const value = Math.max(1, Math.min(images.length, left / width + 1));
      progress.current.style.transform = `scaleX(${value / images.length})`;
    }
  }

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    let width = 0;
    const align = () => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      el.scrollLeft = currentPicture.current * width;
      updateProgress(el.scrollLeft, width);
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => observer.disconnect();
  }, [images]);

  return <article className="feed-card" aria-label={nail.title}>
    <div className="feed-media">
      <div className="feed-frame">
        <div className="feed-pictures" ref={track} onScroll={event => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (!clientWidth) return;
          updateProgress(scrollLeft, clientWidth);
          const next = Math.max(0, Math.min(images.length - 1, Math.round(scrollLeft / clientWidth)));
          if (next !== currentPicture.current) onPicture(next);
        }}>
          {images.map((media, step) => <div className="feed-image" key={imageId(media)} aria-hidden={step !== picture}>
            <Photo image={media} alt={`${nail.title}，第 ${nail.images.indexOf(media) + 1} 张`} eager={Math.abs(picture - step) < 2} />
          </div>)}
        </div>
        <div className="stage-rail" aria-label="图片操作">
          <WishButton wished={wished} locked={locked} onClick={() => onWish(nail, image)} />
          <SourceLink href={nail.sourceUrl} iconOnly />
        </div>
      </div>
      <div className="feed-progress" hidden={images.length < 2} aria-hidden="true"><span ref={progress} /></div>
    </div>
    <section className="feed-caption">
      <h2>{nail.title}</h2>
      {(tags.length > 0 || nail.noteText) && <div className="feed-caption-row">
        {tags.length > 0 && <div className="feed-tags" aria-label="本站标签">
          {tags.map(tag => <span key={tag}>{tag}</span>)}
        </div>}
        {nail.noteText && <button className="text-button feed-expand" type="button" aria-expanded={expanded}
          aria-controls={bodyId} onClick={() => setExpanded(value => !value)}>{expanded ? '收起正文' : '点击展开'}</button>}
      </div>}
      <p className="note-text feed-body" id={bodyId} hidden={!expanded} tabIndex={expanded ? 0 : -1}>{expanded ? nail.noteText : null}</p>
    </section>
  </article>;
}
