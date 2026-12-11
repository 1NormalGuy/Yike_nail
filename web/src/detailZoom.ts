import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react';

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type View = Point & { scale: number; origin?: string };
type TouchDrag = {
  kind: 'pending' | 'pan' | 'native'; id: number; start: Point; last: Point; moved: boolean;
};
type Pinch = {
  kind: 'pinch'; ids: [number, number]; center: Point; distance: number; view: View;
};

const restingView: View = { x: 0, y: 0, scale: 1 };
const gestureThreshold = 7;

const point = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => ({ x: clientX, y: clientY });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const centerOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function relativeToCenter(point: Point, bounds: DOMRect): Point {
  return { x: point.x - bounds.left - bounds.width / 2, y: point.y - bounds.top - bounds.height / 2 };
}

function limits(frame: Size, photo: Size, scale: number): Point {
  const fit = Math.min(frame.width / (photo.width || frame.width), frame.height / (photo.height || frame.height));
  return {
    x: Math.max(0, ((photo.width || frame.width) * fit * scale - frame.width) / 2),
    y: Math.max(0, ((photo.height || frame.height) * fit * scale - frame.height) / 2),
  };
}

function around(view: View, scale: number, start: Point, end: Point, frame: Size, photo: Size): View {
  if (scale <= 1) return restingView;
  const ratio = scale / view.scale;
  const edge = limits(frame, photo, scale);
  return {
    scale,
    x: clamp(end.x - (start.x - view.x) * ratio, -edge.x, edge.x),
    y: clamp(end.y - (start.y - view.y) * ratio, -edge.y, edge.y),
  };
}

function rubberBand(value: number, limit: number) {
  const bound = clamp(value, -limit, limit);
  return bound + clamp((value - bound) * .24, -24, 24);
}

function mouseOrigin(at: Point, bounds: DOMRect) {
  return `${clamp(100 * (at.x - bounds.left) / bounds.width, 0, 100)}% ${clamp(100 * (at.y - bounds.top) / bounds.height, 0, 100)}%`;
}

export function useDetailZoom(track: RefObject<HTMLDivElement | null>, photo: Size) {
  const [view, setView] = useState(restingView);
  const [tracking, setTracking] = useState(false);
  const current = useRef(restingView);
  const touch = useRef<TouchDrag | Pinch>(undefined);
  const tap = useRef<{ at: Point; time: number }>(undefined);
  const lastTouch = useRef(-Infinity);
  const mouse = useRef<{ start: Point; moved: boolean }>(undefined);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  function update(next: View) {
    if (next.scale > 1) window.clearTimeout(resetTimer.current);
    current.current = next;
    setView(next);
  }

  function reset() {
    window.clearTimeout(resetTimer.current);
    touch.current = undefined;
    tap.current = undefined;
    setTracking(false);
    const active = current.current;
    if (active.scale > 1 && active.origin && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update({ x: 0, y: 0, scale: 1, origin: active.origin });
      resetTimer.current = window.setTimeout(() => {
        if (current.current.scale === 1) update(restingView);
      }, 210);
    } else {
      update(restingView);
    }
  }

  function toggle(at?: Point, mouseBounds?: DOMRect) {
    if (current.current.scale > 1) return reset();
    if (mouseBounds && at) return update({ ...restingView, scale: 2, origin: mouseOrigin(at, mouseBounds) });
    if (!at && matchMedia('(pointer: fine)').matches) return update({ ...restingView, scale: 2, origin: '50% 50%' });
    const bounds = track.current?.getBoundingClientRect();
    if (!bounds) return;
    const center = at ? relativeToCenter(at, bounds) : { x: 0, y: 0 };
    update(around(restingView, 2.2, center, center, bounds, photo));
  }

  function startDrag(finger: Touch, moved = false): TouchDrag {
    const at = point(finger);
    return { kind: 'pending', id: finger.identifier, start: at, last: at, moved };
  }

  const startTouch = useEffectEvent((event: TouchEvent) => {
    lastTouch.current = performance.now();
    const element = track.current;
    const [first, second] = Array.from(event.touches);
    if (!element || !first || touch.current?.kind === 'pinch') return;
    if (!second) {
      touch.current = startDrag(first);
      return;
    }
    const bounds = element.getBoundingClientRect();
    const a = point(first);
    const b = point(second);
    touch.current = {
      kind: 'pinch', ids: [first.identifier, second.identifier],
      center: relativeToCenter(centerOf(a, b), bounds), distance: Math.max(1, distance(a, b)),
      view: current.current,
    };
    tap.current = undefined;
    setTracking(true);
    if (event.cancelable) event.preventDefault();
  });

  const moveTouch = useEffectEvent((event: TouchEvent) => {
    const gesture = touch.current;
    const element = track.current;
    if (!gesture || !element) return;
    const fingers = Array.from(event.touches);
    const bounds = element.getBoundingClientRect();
    if (gesture.kind === 'pinch') {
      const first = fingers.find(finger => finger.identifier === gesture.ids[0]);
      const second = fingers.find(finger => finger.identifier === gesture.ids[1]);
      if (!first || !second) return;
      if (event.cancelable) event.preventDefault();
      const a = point(first);
      const b = point(second);
      const scale = clamp(gesture.view.scale * distance(a, b) / gesture.distance, 1, 4);
      const center = relativeToCenter(centerOf(a, b), bounds);
      update(around(gesture.view, scale, gesture.center, center, bounds, photo));
      return;
    }

    if (gesture.kind === 'native') return;
    const finger = fingers.find(finger => finger.identifier === gesture.id);
    if (!finger) return;
    const at = point(finger);
    const active = current.current;
    const edge = limits(bounds, photo, active.scale);
    if (gesture.kind === 'pending') {
      if (distance(at, gesture.start) < gestureThreshold) return;
      gesture.moved = true;
      tap.current = undefined;
      const dy = at.y - gesture.start.y;
      const vertical = Math.abs(dy) > Math.abs(at.x - gesture.start.x);
      // Leave ordinary browsing and vertical drags beyond the image edge to the browser.
      if (active.scale === 1 || !event.cancelable || (vertical && Math.abs(active.y + Math.sign(dy)) > edge.y + .5)) {
        gesture.kind = 'native';
        return;
      }
      gesture.kind = 'pan';
      setTracking(true);
    }

    if (event.cancelable) event.preventDefault();
    update({
      scale: active.scale,
      x: rubberBand(active.x + at.x - gesture.last.x, edge.x),
      y: rubberBand(active.y + at.y - gesture.last.y, edge.y),
    });
    gesture.last = at;
  });

  const finishTouch = useEffectEvent((event: TouchEvent) => {
    lastTouch.current = performance.now();
    const gesture = touch.current;
    const element = track.current;
    if (!gesture || !element) return;
    const [remaining] = Array.from(event.touches);
    if (gesture.kind === 'pinch' && event.touches.length >= 2) return;
    touch.current = remaining ? startDrag(remaining, true) : undefined;
    setTracking(false);

    const active = current.current;
    if (active.scale > 1 && !active.origin) {
      const edge = limits(element.getBoundingClientRect(), photo, active.scale);
      update({ ...active, x: clamp(active.x, -edge.x, edge.x), y: clamp(active.y, -edge.y, edge.y) });
    }
    if (event.type !== 'touchend' || gesture.kind !== 'pending' || gesture.moved || remaining) return;
    const ended = Array.from(event.changedTouches).find(finger => finger.identifier === gesture.id);
    if (!ended) return;
    const at = point(ended);
    const previous = tap.current;
    if (previous && lastTouch.current - previous.time < 320 && distance(previous.at, at) < 36) {
      if (event.cancelable) event.preventDefault();
      tap.current = undefined;
      toggle(at);
    } else {
      tap.current = { at, time: lastTouch.current };
    }
  });

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const onStart = (event: TouchEvent) => startTouch(event);
    const onMove = (event: TouchEvent) => moveTouch(event);
    const onFinish = (event: TouchEvent) => finishTouch(event);
    element.addEventListener('touchstart', onStart, { passive: false });
    element.addEventListener('touchmove', onMove, { passive: false });
    element.addEventListener('touchend', onFinish, { passive: false });
    element.addEventListener('touchcancel', onFinish);
    return () => {
      element.removeEventListener('touchstart', onStart);
      element.removeEventListener('touchmove', onMove);
      element.removeEventListener('touchend', onFinish);
      element.removeEventListener('touchcancel', onFinish);
    };
  }, [track]);

  const align = useEffectEvent(() => {
    const active = current.current;
    if (active.scale <= 1 || active.origin || !track.current) return;
    const edge = limits(track.current.getBoundingClientRect(), photo, active.scale);
    update({ ...active, x: clamp(active.x, -edge.x, edge.x), y: clamp(active.y, -edge.y, edge.y) });
  });

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(() => align());
    observer.observe(element);
    return () => observer.disconnect();
  }, [track]);

  function mouseDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button === 0) mouse.current = { start: point(event), moved: false };
  }

  function mouseMove(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== 'mouse') return;
    const at = point(event);
    if (mouse.current && event.buttons === 1 && distance(mouse.current.start, at) > gestureThreshold) mouse.current.moved = true;
    if (current.current.scale > 1 && current.current.origin) {
      update({ ...current.current, origin: mouseOrigin(at, event.currentTarget.getBoundingClientRect()) });
    }
  }

  function frameClick(event: MouseEvent<HTMLButtonElement>) {
    const native = event.nativeEvent;
    const pointerType = 'pointerType' in native ? native.pointerType : '';
    if (event.detail > 0) {
      if (pointerType === 'touch' || (!pointerType && performance.now() - lastTouch.current < 700) || mouse.current?.moved) return;
      toggle(point(event), event.currentTarget.getBoundingClientRect());
    } else {
      toggle();
    }
  }

  return { view, tracking, reset, toggle, mouseDown, mouseMove, frameClick };
}
