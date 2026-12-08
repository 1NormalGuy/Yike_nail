import { Easing, interpolate, spring } from "remotion";

export const FPS = 60;
export const DURATION = 4500;
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);

export function tween(frame: number, a: number, b: number, from = 0, to = 1) {
  if (b <= a) return frame >= b ? to : from;
  return interpolate(frame, [a, b], [from, to], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE,
  });
}

export function popScale(frame: number, at: number) {
  const t = frame - at;
  if (t < 0 || t > 14) return 1;
  return 1 + Math.sin((t / 14) * Math.PI) * 0.18;
}

export function rise(frame: number, at: number, config = { damping: 14, stiffness: 140 }) {
  return spring({ frame: frame - at, fps: FPS, config });
}

export type FoleyCue = { frame: number; file: string; volume?: number; dur?: number };

export const FOLEY: FoleyCue[] = [
  { frame: 45, file: "bubble_pop.wav" },
  { frame: 110, file: "bubble_pop.wav" },
  { frame: 180, file: "bubble_pop.wav" },
  { frame: 340, file: "sigh.wav", dur: 70, volume: 0.85 },
  { frame: 490, file: "sparkle_whoosh.wav", dur: 50 },
  { frame: 640, file: "bubble_pop.wav" },
  { frame: 860, file: "recipe_unlock.wav", dur: 70, volume: 0.55 },
  { frame: 900, file: "bubble_pop.wav" },
  { frame: 950, file: "bubble_pop.wav" },
  { frame: 1000, file: "bubble_pop.wav" },
  { frame: 1160, file: "sheet_slide.wav", volume: 0.45 },
  { frame: 1268, file: "tap.wav" },
  { frame: 1350, file: "sheet_slide.wav" },
  { frame: 1496, file: "tap.wav" },
  { frame: 1588, file: "bubble_pop.wav" },
  { frame: 1708, file: "tap.wav" },
  { frame: 1785, file: "icon_land.wav", dur: 40 },
  { frame: 1845, file: "tap.wav" },
  { frame: 1865, file: "sparkle_whoosh.wav", dur: 50 },
  { frame: 2055, file: "swipe_step.wav" },
  { frame: 2210, file: "swipe_like.wav", dur: 40 },
  { frame: 2368, file: "swipe_dislike.wav" },
  { frame: 2420, file: "swipe_step.wav" },
  { frame: 2548, file: "copy_tick.wav", volume: 0.8 },
  { frame: 2572, file: "swipe_step.wav", volume: 0.7 },
  { frame: 2648, file: "swipe_like.wav", dur: 40 },
  { frame: 2668, file: "recipe_unlock.wav", dur: 70 },
  { frame: 2720, file: "sheet_slide.wav" },
  { frame: 3062, file: "tap.wav" },
  { frame: 3136, file: "sheet_slide.wav" },
  { frame: 3168, file: "tap.wav", volume: 0.85 },
  { frame: 3196, file: "tap.wav", volume: 0.85 },
  { frame: 3224, file: "tap.wav", volume: 0.85 },
  { frame: 3248, file: "tap.wav" },
  { frame: 3288, file: "tap.wav" },
  { frame: 3410, file: "tap.wav" },
  { frame: 3488, file: "bubble_pop.wav" },
  { frame: 3688, file: "sheet_slide.wav" },
  { frame: 3888, file: "copy_tick.wav" },
  { frame: 4024, file: "tap.wav" },
  { frame: 4160, file: "recipe_unlock.wav", dur: 80, volume: 0.55 },
];

export const DUCK: Array<[number, number]> = [
  [300, 530],
  [860, 1120],
  [1560, 1760],
  [2310, 2570],
  [2620, 2980],
  [3380, 3560],
  [4080, 4280],
];

export function bgmVolume(frame: number) {
  let duck = 1;
  for (const [a, b] of DUCK) {
    if (frame >= a - 8 && frame <= b + 10) {
      const enter = tween(frame, a - 8, a + 6, 1, 0.36);
      const leave = tween(frame, b, b + 10, 0.36, 1);
      duck = Math.min(duck, frame < b ? enter : leave);
    }
  }
  const outro = tween(frame, 4380, 4500, 1, 0);
  return duck * outro;
}
