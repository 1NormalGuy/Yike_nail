import type { ReactNode } from 'react';
import { imageId, type Nail, type NailImage } from './data';
import type { ClusterCard } from './recommend';
import { CloseButton, Dialog, Photo, useDialogClose, WishButton } from './ui';
import './detailFeatures.css';

export type DetailPanel = 'designs';

function DesignChoiceButton({ label, onClick, children }: {
  label: string; onClick: () => void; children: ReactNode;
}) {
  const requestClose = useDialogClose();
  return <button type="button" className="detail-design-open" aria-label={label}
    onClick={() => requestClose ? requestClose(onClick) : onClick()}>{children}</button>;
}

function FeatureDialog({ title, onClose, children, notice }: {
  title: string; onClose: () => void; children: ReactNode; notice?: ReactNode;
}) {
  return <Dialog title={title} onClose={onClose} onEdgeBack={onClose} top={notice} className="detail-feature-dialog">
    <header className="detail-feature-header">
      <div><h2>{title}</h2></div>
      <CloseButton onClose={onClose} />
    </header>
    {children}
  </Dialog>;
}

export function DesignDrawer({ nail, cards, current, loading, onClose, onChoose, isWished, onWish, notice }: {
  nail: Nail; cards: ClusterCard[]; current: NailImage; loading: boolean; onClose: () => void;
  onChoose: (image: NailImage) => void; isWished: (image: NailImage) => boolean; onWish: (image: NailImage) => void;
  notice?: ReactNode;
}) {
  return <FeatureDialog title="本帖不同设计" onClose={onClose} notice={notice}>
    {loading ? <p className="detail-feature-body" role="status">正在加载设计…</p>
      : cards.length === 0 ? <p className="detail-feature-body">这篇笔记暂时没有平铺设计。</p>
        : <ul className="detail-design-grid">
          {cards.map(({ clusterKey, image, allImageIds }, index) => {
            const selected = allImageIds.includes(imageId(current));
            const title = `设计 ${index + 1}`;
            return <li className="detail-design-card" data-current={selected} key={clusterKey}>
              <DesignChoiceButton label={`查看${title}`} onClick={() => onChoose(image)}>
                <Photo image={image} preferPreview alt={`${nail.title} · ${title}`} />
              </DesignChoiceButton>
              <div className="detail-design-caption">
                <span>{title}{selected && <small>当前款</small>}</span>
                <WishButton wished={isWished(image)} target={title} onClick={() => onWish(image)} />
              </div>
            </li>;
          })}
        </ul>}
  </FeatureDialog>;
}
