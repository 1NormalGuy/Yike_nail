import { CAT, DARK, FLOWER, LILAC, MEOW, NUDE, STATS, comma, type DemoNail } from "./demo";
import {
  ADD_BTN_C, ADD_ROW, ADD_ROW_C, AVATAR, AVATAR_C, CHIP, CONFIRM_ICON, CONFIRM_ICON_C,
  DETAIL_IMAGE_C, DOCK, GALLERY_FILTER, GALLERY_FILTER_C, GALLERY_SEARCH_C, HOME_ICON,
  PALETTE_C, PALETTE_TILE, PICK, SHARE_C, SOURCE_C, SW, SH, WISH,
} from "./layout";
import { popScale, rise, tween } from "./timeline";

export type JiangMood =
  | "stressed" | "curious" | "shocked_blush" | "star_eyes" | "clap"
  | "pout" | "soft" | "proud_nod" | "wow" | "holding_bouquet";
export type LuMood =
  | "cool_entrance" | "explaining" | "shy_blush" | "indulgent_shrug" | "giving_bouquet";

export type Layer = {
  nail: DemoNail;
  x: number;
  y: number;
  rot: number;
  op: number;
  scale: number;
  z: number;
  stamp?: { kind: "like" | "dislike"; text: string; op: number };
  badge?: "like" | "dislike" | null;
};

export type FeedState = {
  layers: Layer[];
  wish: number;
  wishScale: number;
  recipe: string;
  recipeFlash: number;
  recipeOpen: number;
  hint: boolean;
};

export type GalleryState = {
  enter: number;
  filter: number;
  group: 0 | 1 | 2;
  style: boolean;
  shape: boolean;
  mood: boolean;
  search: number;
  query: string;
  mode: "browse" | "filtered" | "search" | "wish";
  scroll: number;
  wish: number;
};

export type DetailState = { open: number; index: number; zoom: number; toast: number; source: number };
export type HomeState = { land: number; press: number; open: number };

export type Screen =
  | { kind: "feed"; feed: FeedState; safari: { sheet: number } | null }
  | { kind: "confirm"; enter: number }
  | { kind: "home"; home: HomeState; feed: FeedState }
  | { kind: "gallery"; gallery: GalleryState }
  | { kind: "detail"; detail: DetailState };

export type Cursor = {
  x: number; y: number; op: number; press: number; ripple: number;
  trail: { x: number; y: number }[];
};
export type Spot = { x: number; y: number; w: number; h: number; r: number; op: number };

export type Scene = {
  warm: number;
  phone: { op: number; scale: number; x: number; y: number };
  camera: { scale: number; focusX: number; focusY: number };
  spotlight: Spot | null;
  cursor: Cursor | null;
  screen: Screen;
  lu: { x: number; y: number; op: number; mood: LuMood };
  jiang: { x: number; y: number; op: number; mood: JiangMood };
  luLine?: string;
  jiangLine?: string;
  callout: string;
  accent?: string;
  chips: { text: string; op: number; y: number }[];
  pains: { text: string; op: number; x: number; y: number }[];
  end: number;
  bouquet: number;
  hearts: number;
  sigh: number;
  shots: number;
};

function linear(frame: number, a: number, b: number) {
  return Math.min(1, Math.max(0, (frame - a) / Math.max(1, b - a)));
}

const card = (nail: DemoNail, patch: Partial<Layer> = {}): Layer => ({
  nail, x: 0, y: 0, rot: 0, op: 1, scale: 1, z: 1, ...patch,
});

function layersAt(frame: number): Layer[] {
  if (frame < 2055) return [card(LILAC, { y: 26, scale: 0.965, z: 1 }), card(CAT, { z: 2 })];
  const up = linear(frame, 2055, 2120);
  if (frame < 2120) {
    return [
      card(LILAC, { y: (1 - up) * 690, scale: 0.965 + up * 0.035, z: 1 }),
      card(CAT, { y: -up * 760, z: 2, op: 1 - up * 0.12 }),
    ];
  }
  if (frame < 2135) return [card(DARK, { y: 22, scale: 0.965, z: 1 }), card(LILAC, { z: 2 })];
  const like = linear(frame, 2135, 2245);
  if (frame < 2245) {
    return [
      card(DARK, { y: 22 * (1 - like), scale: 0.965 + like * 0.035, z: 1 }),
      card(LILAC, {
        x: like < 0.78 ? like * 210 : 164 + ((like - 0.78) / 0.22) * 520,
        rot: Math.min(like, 0.78) * 14, z: 2,
        op: like < 0.86 ? 1 : 1 - (like - 0.86) / 0.14,
        stamp: { kind: "like", text: "喜欢", op: Math.min(1, like * 2.4) },
      }),
    ];
  }
  if (frame < 2320) return [card(NUDE, { y: 22, scale: 0.965, z: 1 }), card(DARK, { z: 2 })];
  const dislike = linear(frame, 2320, 2405);
  if (frame < 2405) {
    return [
      card(NUDE, { scale: 0.965 + dislike * 0.035, z: 1 }),
      card(DARK, {
        x: -dislike * 640, rot: -dislike * 12, z: 2,
        op: dislike < 0.86 ? 1 : 1 - (dislike - 0.86) / 0.14,
        stamp: { kind: "dislike", text: "不喜欢", op: Math.min(1, dislike * 2.1) },
      }),
    ];
  }
  if (frame < 2420) return [card(NUDE, { z: 2 })];
  const down = linear(frame, 2420, 2492);
  if (frame < 2492) {
    return [
      card(NUDE, { y: down * 720, z: 1, op: 1 - down * 0.25 }),
      card(DARK, { y: (1 - down) * -700, z: 2, badge: "dislike" }),
    ];
  }
  if (frame < 2520) return [card(DARK, { z: 2, badge: "dislike" })];
  const undo = linear(frame, 2520, 2564);
  if (frame < 2564) {
    return [card(DARK, {
      x: -undo * 160, rot: -undo * 4, z: 2,
      badge: undo > 0.7 ? null : "dislike",
      stamp: { kind: "dislike", text: "取消不喜欢", op: Math.min(1, undo * 1.7) },
    })];
  }
  if (frame < 2568) return [card(NUDE, { y: 24, scale: 0.965, z: 1 }), card(DARK, { z: 2 })];
  const next = linear(frame, 2568, 2594);
  if (frame < 2594) {
    return [
      card(NUDE, { y: (1 - next) * 700, scale: 0.965 + next * 0.035, z: 2 }),
      card(DARK, { y: -next * 740, z: 1 }),
    ];
  }
  if (frame < 2595) return [card(MEOW, { y: 22, scale: 0.965, z: 1 }), card(NUDE, { z: 2 })];
  const love = linear(frame, 2595, 2670);
  if (frame < 2670) {
    return [
      card(MEOW, { scale: 0.965 + love * 0.035, z: 1 }),
      card(NUDE, {
        x: love * 640, rot: love * 12, z: 2,
        op: love < 0.86 ? 1 : 1 - (love - 0.86) / 0.14,
        stamp: { kind: "like", text: "喜欢", op: Math.min(1, love * 2.1) },
      }),
    ];
  }
  return [card(FLOWER, { y: 18, scale: 0.965, z: 1 }), card(MEOW, { z: 2 })];
}

function feedAt(frame: number): FeedState {
  const wish = frame >= 2210 ? 6 : 5;
  const recipe = frame >= 2668 ? "裸粉豆沙" : "5/6";
  return {
    layers: layersAt(frame),
    wish,
    wishScale: popScale(frame, 2210),
    recipe,
    recipeFlash: frame >= 2668 && frame < 2788 ? 1 - (frame - 2668) / 120 : 0,
    recipeOpen: frame < 2700 ? 0 : frame < 3000 ? tween(frame, 2700, 2755) : tween(frame, 3000, 3024, 1, 0),
    hint: frame < 2240,
  };
}

function galleryAt(frame: number): GalleryState {
  let group: 0 | 1 | 2 = 0;
  if (frame >= 3184) group = 1;
  if (frame >= 3210) group = 2;
  let mode: GalleryState["mode"] = "browse";
  if (frame >= 3268) mode = "filtered";
  if (frame >= 3306) mode = "search";
  if (frame >= 3410) mode = "wish";
  return {
    enter: tween(frame, 3062, 3096),
    filter: frame < 3136 ? 0 : frame < 3248 ? tween(frame, 3136, 3156) : tween(frame, 3248, 3270, 1, 0),
    group,
    style: frame >= 3168,
    shape: frame >= 3196,
    mood: frame >= 3224,
    search: frame < 3288 ? 0 : tween(frame, 3288, 3308),
    query: frame >= 3304 ? "猫眼" : "",
    mode,
    scroll: mode === "wish" ? tween(frame, 3488, 3640, 0, 140) : 0,
    wish: 6,
  };
}

function detailAt(frame: number): DetailState {
  let zoom = 1;
  if (frame >= 3728 && frame < 3760) zoom = tween(frame, 3728, 3750, 1, 2);
  else if (frame >= 3760 && frame < 3792) zoom = tween(frame, 3760, 3792, 2, 1);
  return {
    open: tween(frame, 3668, 3712),
    index: frame >= 3742 ? 1 : 0,
    zoom,
    toast: frame < 3888 ? 0 : tween(frame, 3888, 3902) * (frame < 4040 ? 1 : tween(frame, 4040, 4080, 1, 0.2)),
    source: frame >= 3996 ? 1 : 0,
  };
}

function ripple(frame: number, at: number) {
  if (frame < at || frame > at + 22) return -1;
  return (frame - at) / 22;
}

function drag(frame: number, a: number, b: number, x0: number, y0: number, x1: number, y1: number): Cursor {
  const p = tween(frame, a, b);
  const x = x0 + (x1 - x0) * p;
  const y = y0 + (y1 - y0) * p;
  const trail = Array.from({ length: 7 }, (_, index) => {
    const t = Math.max(0, p - (6 - index) * 0.07);
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
  });
  return { x, y, op: 1, press: 1, ripple: -1, trail };
}

function tapCursor(frame: number, x: number, y: number, at: number, from = at - 50): Cursor {
  return {
    x: tween(frame, from, at - 8, x - 70, x),
    y: tween(frame, from, at - 8, y - 40, y),
    op: 1,
    press: frame >= at && frame < at + 6 ? 1 : 0,
    ripple: ripple(frame, at),
    trail: [],
  };
}

function cursorAt(frame: number): Cursor | null {
  if (frame >= 1188 && frame < 1335) return tapCursor(frame, SHARE_C.x, SHARE_C.y, 1268, 1190);
  if (frame >= 1420 && frame < 1545) return tapCursor(frame, ADD_ROW_C.x, ADD_ROW_C.y, 1496, 1424);
  if (frame >= 1660 && frame < 1755) return tapCursor(frame, ADD_BTN_C.x, ADD_BTN_C.y, 1708, 1662);
  if (frame >= 1808 && frame < 1905) return tapCursor(frame, HOME_ICON.x + 37, HOME_ICON.y + 37, 1845, 1810);
  if (frame >= 2048 && frame < 2122) return drag(frame, 2055, 2120, 205, 590, 205, 300);
  if (frame >= 2130 && frame < 2248) return drag(frame, 2135, 2235, 120, 460, 360, 390);
  if (frame >= 2314 && frame < 2408) return drag(frame, 2320, 2395, 280, 450, 40, 400);
  if (frame >= 2414 && frame < 2494) return drag(frame, 2420, 2490, 205, 280, 205, 620);
  if (frame >= 2514 && frame < 2566) return drag(frame, 2520, 2560, 230, 460, 90, 430);
  if (frame >= 2566 && frame < 2595) return drag(frame, 2568, 2594, 205, 560, 205, 320);
  if (frame >= 2590 && frame < 2672) return drag(frame, 2595, 2664, 110, 470, 350, 400);
  if (frame >= 3028 && frame < 3110) return tapCursor(frame, PICK.x + PICK.w / 2, PICK.y + PICK.h / 2, 3062, 3032);
  if (frame >= 3112 && frame < 3180) return tapCursor(frame, GALLERY_FILTER_C.x, GALLERY_FILTER_C.y, 3136, 3116);
  if (frame >= 3155 && frame < 3188) return tapCursor(frame, 120, 560, 3168, 3158);
  if (frame >= 3184 && frame < 3212) return tapCursor(frame, 200, 560, 3196, 3186);
  if (frame >= 3210 && frame < 3242) return tapCursor(frame, 160, 560, 3224, 3212);
  if (frame >= 3236 && frame < 3272) return tapCursor(frame, 320, 820, 3248, 3238);
  if (frame >= 3272 && frame < 3340) return tapCursor(frame, GALLERY_SEARCH_C.x, GALLERY_SEARCH_C.y, 3288, 3274);
  if (frame >= 3372 && frame < 3460) return tapCursor(frame, WISH.x + 20, WISH.y + 20, 3410, 3376);
  if (frame >= 3840 && frame < 3945) return tapCursor(frame, PALETTE_C.x, PALETTE_C.y, 3888, 3848);
  if (frame >= 3978 && frame < 4065) return tapCursor(frame, SOURCE_C.x, SOURCE_C.y, 4024, 3984);
  return null;
}

function spotlightAt(frame: number): Spot | null {
  const hole = (box: { x: number; y: number; w: number; h: number }, r: number, a: number, b: number, c: number, d: number): Spot => ({
    ...box, r, op: tween(frame, a, b) * tween(frame, c, d, 1, 0),
  });
  if (frame >= 1152 && frame < 1348) return hole({ x: SHARE_C.x - 24, y: SHARE_C.y - 24, w: 48, h: 48 }, 16, 1152, 1168, 1328, 1348);
  if (frame >= 1404 && frame < 1548) return hole(ADD_ROW, 16, 1404, 1420, 1524, 1548);
  if (frame >= 1652 && frame < 1752) return hole({ x: ADD_BTN_C.x - 36, y: ADD_BTN_C.y - 20, w: 72, h: 40 }, 14, 1652, 1666, 1736, 1752);
  if (frame >= 2662 && frame < 2748) return hole(CHIP, 18, 2662, 2676, 2724, 2748);
  if (frame >= 3020 && frame < 3098) return hole(PICK, 22, 3020, 3034, 3078, 3098);
  if (frame >= 3124 && frame < 3200) return hole(GALLERY_FILTER, 14, 3124, 3136, 3176, 3200);
  if (frame >= 3376 && frame < 3468) return hole(WISH, 16, 3376, 3390, 3448, 3468);
  if (frame >= 3828 && frame < 3955) return hole(PALETTE_TILE, 14, 3828, 3844, 3935, 3955);
  if (frame >= 3972 && frame < 4072) return hole({ x: SOURCE_C.x - 78, y: SOURCE_C.y - 22, w: 156, h: 44 }, 16, 3972, 3988, 4052, 4072);
  return null;
}

function cameraAt(frame: number) {
  let scale = 1;
  let focusX = SW / 2;
  let focusY = SH / 2;
  const look = (fx: number, fy: number, s: number) => { focusX = fx; focusY = fy; scale = s; };
  if (frame >= 860 && frame < 1140) {
    const zoom = frame < 1000 ? tween(frame, 870, 960, 1, 1.42) : tween(frame, 1040, 1130, 1.42, 1);
    look(150, 210, zoom);
  } else if (frame >= 1148 && frame < 1350) {
    look(SHARE_C.x, SHARE_C.y, tween(frame, 1155, 1220, 1, 1.68));
  } else if (frame >= 1350 && frame < 1560) {
    look(ADD_ROW_C.x, ADD_ROW_C.y, tween(frame, 1362, 1430, 1.2, 1.55));
  } else if (frame >= 1560 && frame < 1652) {
    look(SW / 2, SH / 2, 1);
  } else if (frame >= 1652 && frame < 1770) {
    look(ADD_BTN_C.x, ADD_BTN_C.y, tween(frame, 1652, 1700, 1.34, 1.55));
  } else if (frame >= 1770 && frame < 1864) {
    look(HOME_ICON.x + 37, HOME_ICON.y + 30, 1.18);
  } else if (frame >= 2660 && frame < 2724) {
    look(CHIP.x + CHIP.w / 2, CHIP.y + 18, tween(frame, 2660, 2695, 1, 1.58));
  } else if (frame >= 2724 && frame < 3010) {
    look(SW / 2, 430, tween(frame, 2724, 2780, 1.05, 1.16));
  } else if (frame >= 3016 && frame < 3100) {
    look(PICK.x + PICK.w / 2, PICK.y + 20, tween(frame, 3016, 3055, 1, 1.65));
  } else if (frame >= 3130 && frame < 3272) {
    look(SW / 2, 640, 1.22);
  } else if (frame >= 3288 && frame < 3360) {
    look(SW / 2, 390, 1.12);
  } else if (frame >= 3370 && frame < 3488) {
    look(WISH.x + 16, WISH.y + 16, tween(frame, 3370, 3420, 1, 1.5));
  } else if (frame >= 3672 && frame < 3792) {
    const s = frame < 3748 ? tween(frame, 3688, 3740, 1.05, 1.85) : tween(frame, 3764, 3792, 1.85, 1.08);
    look(DETAIL_IMAGE_C.x, DETAIL_IMAGE_C.y, s);
  } else if (frame >= 3792 && frame < 3964) {
    look(PALETTE_C.x, PALETTE_C.y, tween(frame, 3792, 3848, 1.08, 1.62));
  } else if (frame >= 3964 && frame < 4080) {
    look(SOURCE_C.x, SOURCE_C.y, tween(frame, 3964, 4010, 1.2, 1.5));
  }
  return { scale, focusX, focusY };
}

function screenAt(frame: number): Screen {
  const feed = feedAt(frame);
  if (frame >= 3668 && frame < 4080) return { kind: "detail", detail: detailAt(frame) };
  if (frame >= 3062 && frame < 3668) return { kind: "gallery", gallery: galleryAt(frame) };
  if (frame >= 1770 && frame < 1912) return { kind: "home", home: { land: rise(frame, 1785), press: frame >= 1845 && frame < 1852 ? 1 : 0, open: tween(frame, 1865, 1910) }, feed };
  if (frame >= 1510 && frame < 1770) return { kind: "confirm", enter: tween(frame, 1510, 1555) };
  if (frame >= 1140 && frame < 1510) return { kind: "feed", feed, safari: { sheet: tween(frame, 1350, 1368) } };
  return { kind: "feed", feed, safari: null };
}

function jiangMood(frame: number): JiangMood {
  if (frame < 540) return "stressed";
  if (frame < 840) return "curious";
  if (frame < 1140) return "shocked_blush";
  if (frame < 1560) return "curious";
  if (frame < 1770) return "star_eyes";
  if (frame < 2040) return "clap";
  if (frame < 2135) return "curious";
  if (frame < 2310) return "star_eyes";
  if (frame < 2460) return "pout";
  if (frame < 2580) return "soft";
  if (frame < 3000) return "wow";
  if (frame < 3360) return "proud_nod";
  if (frame < 3660) return "clap";
  if (frame < 4080) return "wow";
  return "holding_bouquet";
}

function luMood(frame: number): LuMood {
  if (frame < 840) return "cool_entrance";
  if (frame < 1140) return "shy_blush";
  if (frame < 1560) return "explaining";
  if (frame < 1770) return "shy_blush";
  if (frame < 2310) return "explaining";
  if (frame < 2580) return "indulgent_shrug";
  if (frame < 3000) return "shy_blush";
  if (frame < 4080) return "explaining";
  return "giving_bouquet";
}

function story(frame: number) {
  let callout = "把偏爱写进每一行代码里";
  let accent: string | undefined = "偏爱";
  let luLine: string | undefined;
  let jiangLine: string | undefined;
  if (frame < 300) { callout = "刷半小时 · 全是广告与色差"; accent = "广告与色差"; }
  else if (frame < 540) { callout = "选美甲，怎么比做美甲还累？"; accent = "还累"; jiangLine = "明天就要去美甲店了！到底做哪一款嘛？！"; }
  else if (frame < 840) { callout = "专为她打造的灵感馆 · Yike Nail"; accent = "Yike Nail"; if (frame >= 640) luLine = "别翻相册了。这是专门写给你的 — Yike Nail。"; }
  else if (frame < 1140) {
    callout = `${comma(STATS.images)} 张实拍 · AI 过滤广告与色差`; accent = "AI 过滤";
    jiangLine = "叫 Yike Nail 就算了……这头像怎么是我？";
    luLine = `咳。${STATS.notes} 款、${comma(STATS.images)} 张，27B 滤掉了广告。只有一位 VIP。`;
  } else if (frame < 1350) { callout = "Step 1 · 在 Safari 点底部「分享」"; accent = "分享"; luLine = "第一步，点 Safari 最底下的「分享」。"; }
  else if (frame < 1560) { callout = "Step 2 · 选择「添加到主屏幕」"; accent = "添加到主屏幕"; luLine = "菜单里找到「添加到主屏幕」。"; }
  else if (frame < 1770) {
    callout = "Step 3 · 捧花图标 · 点击「添加」"; accent = "添加";
    jiangLine = "连桌面图标都是捧着花的我。";
    luLine = "每次解锁手机，都能看见花。";
  } else if (frame < 2040) { callout = "即刻变身全屏独立 Web App"; accent = "Web App"; luLine = "地址栏消失了。现在它是你的美甲 App。"; }
  else if (frame < 2310) { callout = "上滑换一张 · 右滑喜欢存进想做"; accent = "右滑喜欢"; luLine = "向上滑看下一张。心动了，就往右滑。"; }
  else if (frame < 2580) {
    callout = "左滑避雷 · 下滑回看 · 同向再滑反悔"; accent = "反悔";
    jiangLine = frame < 2460 ? "哎呀，手滑了。" : undefined;
    luLine = frame >= 2420 ? "下滑回来，同方向再滑一次就能反悔。" : "不喜欢，就往左滑。";
  } else if (frame < 3000) {
    callout = "每滑一张更懂你 · 生成审美配方"; accent = "审美配方";
    jiangLine = "越滑越准，全推到我心坎上了。";
    luLine = "奶透短甲和小珍珠，都记在模型里了。";
  } else if (frame < 3360) { callout = "细心挑 · 工艺 / 甲型 / 氛围"; accent = "细心挑"; luLine = "切到「细心挑」，三个维度随便组合，也能搜。"; }
  else if (frame < 3660) { callout = "一键打开「想做」· 进店直接看"; accent = "想做"; jiangLine = "进店直接打开「想做」，给美甲师看。"; }
  else if (frame < 4080) { callout = "多图放大 · 色号一键复制 · 直达原帖"; accent = "一键复制"; luLine = "放大看手绘，色号也能一键复制。"; }
  else if (frame < 4290) {
    callout = "把偏爱写进每一行代码里"; accent = "偏爱";
    luLine = "找款、去广告、记喜好，都交给我。";
    jiangLine = "谢谢我的专属程序员。";
  } else { callout = ""; accent = undefined; }
  if (frame >= 320 && frame < 540) jiangLine = "明天就要去美甲店了！到底做哪一款嘛？！";
  return { callout, accent, luLine, jiangLine };
}

export function sceneAt(frame: number): Scene {
  const enter = frame < 530 ? 0 : rise(frame, 548);
  let phoneScale = frame < 530 ? 0 : enter;
  let phoneOp = frame < 530 ? 0 : tween(frame, 548, 630);
  let phoneX = 0;
  let phoneY = (1 - (frame < 530 ? 0 : enter)) * -30;
  if (frame >= 4080) {
    const recede = tween(frame, 4080, 4200);
    phoneScale *= 1 - recede * 0.3;
    phoneOp *= 1 - recede * 0.65;
    phoneY += recede * -28;
    phoneX += recede * 36;
  }
  if (frame >= 4290) phoneOp *= tween(frame, 4290, 4360, 1, 0);
  const fadeCast = tween(frame, 4290, 4370, 1, 0);
  const luIn = frame < 540 ? 0 : Math.min(1, rise(frame, 560) * 1.3);
  const jiangX = frame < 540 ? 1470 : tween(frame, 540, 760, 1470, 1420);
  const spoken = story(frame);
  const chipWindow = tween(frame, 860, 888) * tween(frame, 1088, 1136, 1, 0);
  return {
    warm: tween(frame, 490, 548),
    phone: { op: phoneOp, scale: phoneScale, x: phoneX, y: phoneY },
    camera: cameraAt(frame),
    spotlight: spotlightAt(frame),
    cursor: cursorAt(frame),
    screen: screenAt(frame),
    lu: { x: -220 + 740 * luIn, y: 900, op: luIn * fadeCast, mood: luMood(frame) },
    jiang: { x: jiangX + (frame >= 4080 ? tween(frame, 4100, 4220, 0, -40) : 0), y: 900, op: fadeCast, mood: jiangMood(frame) },
    luLine: spoken.luLine,
    jiangLine: spoken.jiangLine,
    callout: spoken.callout,
    accent: spoken.accent,
    chips: [
      { text: `${comma(STATS.images)} 张高清大图`, op: chipWindow * tween(frame, 860, 890), y: 150 },
      { text: "27B AI 筛除广告废片", op: chipWindow * tween(frame, 910, 940), y: 230 },
      { text: "唯一强调色 · 玫瑰豆沙", op: chipWindow * tween(frame, 930, 955), y: 310 },
    ],
    pains: [
      { text: "全是广告", op: tween(frame, 45, 68) * tween(frame, 470, 520, 1, 0), x: 780, y: 210 },
      { text: "滤镜色差", op: tween(frame, 110, 134) * tween(frame, 470, 520, 1, 0), x: 1320, y: 180 },
      { text: "截图淹没相册", op: tween(frame, 180, 206) * tween(frame, 470, 520, 1, 0), x: 900, y: 390 },
    ],
    end: tween(frame, 4296, 4388),
    bouquet: frame < 4090 ? 0 : linear(frame, 4120, 4260),
    hearts: tween(frame, 4140, 4200) * tween(frame, 4270, 4340, 1, 0),
    sigh: tween(frame, 330, 390) * tween(frame, 450, 520, 1, 0),
    shots: frame,
  };
}

export const PHONE_W = SW + 22;
export const PHONE_H = SH + 22;
