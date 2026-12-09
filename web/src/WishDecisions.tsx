import { lazy, Suspense, useEffect, useState } from 'react';
import { Columns2, Sparkles } from 'lucide-react';
import { getStored, setStored, type Nail, type NailImage } from './data';
import { ToolBoundary, ToolLoading } from './ui';
import './wishDecisions.css';

const WishTournament = lazy(() => import('./WishDecisionPanels').then(module => ({ default: module.WishTournament })));
const WishPairCompare = lazy(() => import('./WishDecisionPanels').then(module => ({ default: module.WishPairCompare })));

export const WISH_PRIORITY_KEY = 'yike-wish-priority-v1';
export const WISH_PRIORITY_EVENT = 'yike-wish-priority-change';

export interface WishPhoto { key: string; nail: Nail; image: NailImage }
export type WishDecisionPanel = 'compare' | 'duel';

export function useWishPriority() {
  const [priority, setPriority] = useState(() => getStored<string>(WISH_PRIORITY_KEY, ''));
  useEffect(() => {
    const sync = () => setPriority(getStored<string>(WISH_PRIORITY_KEY, ''));
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === WISH_PRIORITY_KEY) sync(); };
    window.addEventListener(WISH_PRIORITY_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WISH_PRIORITY_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return {
    priority,
    pin: (key: string) => {
      setPriority(key);
      if (setStored(WISH_PRIORITY_KEY, key)) window.dispatchEvent(new Event(WISH_PRIORITY_EVENT));
    },
  };
}

export function WishDecisions({ photos, onPin, panel, onPanelChange }: {
  photos: WishPhoto[]; onPin: (photo: WishPhoto) => void;
  panel?: WishDecisionPanel; onPanelChange?: (panel?: WishDecisionPanel) => void;
}) {
  const close = () => onPanelChange?.();
  return <>
    {photos.length >= 4 && <button type="button" className="button wish-tools-button decision-entry"
      onClick={() => onPanelChange?.('compare')}>
      <Sparkles size={16} aria-hidden="true" />30 秒二选一
    </button>}
    {photos.length >= 2 && <button type="button" className="button wish-tools-button"
      onClick={() => onPanelChange?.('duel')}>
      <Columns2 size={16} aria-hidden="true" />双款比对
    </button>}
    {panel === 'compare' && photos.length >= 4 && <ToolBoundary onClose={close}><Suspense fallback={<ToolLoading onClose={close} />}>
      <WishTournament photos={photos} onClose={close} onPin={onPin} />
    </Suspense></ToolBoundary>}
    {panel === 'duel' && photos.length >= 2 && <ToolBoundary onClose={close}><Suspense fallback={<ToolLoading onClose={close} />}>
      <WishPairCompare photos={photos} onClose={close} onPin={onPin} />
    </Suspense></ToolBoundary>}
  </>;
}
