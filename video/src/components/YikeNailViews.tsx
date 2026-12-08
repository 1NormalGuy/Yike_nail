import type { CSSProperties } from "react";
import { Check, ExternalLink, Heart, Images, LayoutGrid, RotateCw, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { Img, staticFile } from "remotion";
import { BROWSE_NAILS, FLOWER, MEOW, NAILS, WISH_NAILS, type DemoNail } from "../demo";
import {
  AVATAR, CHIP, DOCK, GALLERY_FILTER, GALLERY_SEARCH, PALETTE_C, PALETTE_TILE, PICK, SH, SOURCE_C, SW, WISH,
} from "../layout";
import type { DetailState, FeedState, GalleryState, Layer } from "../scene";
import { C, MONO, SANS, SERIF } from "../theme";

function Swatch({ color, large = false }: { color: string; large?: boolean }) {
  return (
    <span style={{
      position: "relative", display: "inline-block", width: large ? 22 : 11, aspectRatio: "1 / 1.35",
      background: color, borderRadius: "58% 58% 49% 49% / 54% 54% 46% 46%",
      boxShadow: "inset 0 0 0 1px rgba(44,33,29,0.13), inset -2px -2px 4px rgba(44,33,29,0.08)",
    }}>
      <span style={{
        position: "absolute", top: "16%", left: "18%", width: "46%", height: "17%", borderRadius: "60%",
        background: "rgba(255,253,251,0.69)", transform: "rotate(-26deg)",
      }} />
    </span>
  );
}

function Status({ light = false }: { light?: boolean }) {
  return (
    <div style={{
      position: "absolute", left: 0, right: 0, top: 0, height: 32, display: "flex",
      alignItems: "center", justifyContent: "space-between", padding: "10px 18px 0",
      color: light ? "#fff" : C.ink, fontFamily: SANS, fontWeight: 600, fontSize: 14, zIndex: 4,
    }}>
      <span>9:41</span>
      <span style={{ display: "flex", gap: 5, alignItems: "center" }}>
        <span style={{ width: 15, height: 10, border: `1.4px solid ${light ? "#fff" : C.ink}`, borderRadius: 2, position: "relative" }}>
          <span style={{ position: "absolute", inset: 1, right: 3, background: light ? "#fff" : C.ink }} />
        </span>
      </span>
    </div>
  );
}

function Brand() {
  return (
    <div style={{ position: "absolute", left: AVATAR.x, top: AVATAR.y - 6, display: "flex", alignItems: "center", gap: 8, height: 44 }}>
      <Img src={staticFile("icons/brand-avatar.webp")} style={{
        width: 32, height: 32, borderRadius: 999, objectFit: "cover",
        boxShadow: "0 1px 4px rgba(44,33,29,0.11)", outline: "1px solid rgba(0,0,0,0.1)", outlineOffset: -1,
      }} />
      <span style={{ fontFamily: SERIF, fontWeight: 400, fontSize: 22, letterSpacing: -0.6, color: C.ink }}>Yike Nail</span>
    </div>
  );
}

function WishButton({ count, active, scale }: { count: number; active?: boolean; scale: number }) {
  return (
    <div style={{
      position: "absolute", left: WISH.x, top: WISH.y, width: WISH.w, height: WISH.h, borderRadius: 999,
      display: "grid", placeItems: "center", color: C.roseDeep,
      background: active ? C.roseSoft : "transparent",
    }}>
      <Heart size={20} fill={active ? "currentColor" : "none"} style={{ transform: `scale(${scale})` }} />
      {count > 0 && (
        <span style={{
          position: "absolute", top: 0, right: -2, minWidth: 16, height: 16, padding: "0 4px",
          borderRadius: 999, background: C.roseDeep, color: C.surface, fontSize: 10,
          display: "grid", placeItems: "center", boxShadow: `0 0 0 2px ${C.canvas}`, fontFamily: SANS,
        }}>{count}</span>
      )}
    </div>
  );
}

function ModeDock({ index }: { index: 0 | 1 }) {
  return (
    <div style={{
      position: "absolute", left: DOCK.x, top: DOCK.y, width: DOCK.w, height: DOCK.h,
      display: "flex", alignItems: "center", gap: 8,
    }}>
      <div style={{
        position: "relative", flex: 1, height: 52, borderRadius: 999, padding: 4,
        background: "rgba(255,253,251,0.88)", border: "1px solid rgba(255,253,251,0.92)",
        boxShadow: C.raised, display: "grid", gridTemplateColumns: "1fr 1fr",
      }}>
        <div style={{
          position: "absolute", top: 4, bottom: 4, left: 4, width: "calc(50% - 6px)", borderRadius: 999,
          background: C.roseSoft, border: "1px solid rgba(173,75,84,0.19)",
          transform: `translateX(${index * 100}%)`,
        }} />
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: index === 0 ? C.roseDeep : C.ink2, fontWeight: 700, fontSize: 14, fontFamily: SANS }}>
          <Sparkles size={16} /><span>随心选</span>
        </div>
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: index === 1 ? C.roseDeep : C.ink2, fontWeight: 700, fontSize: 14, fontFamily: SANS }}>
          <LayoutGrid size={16} /><span>细心挑</span>
        </div>
      </div>
      <div style={{
        width: 48, height: 48, borderRadius: 999, display: "grid", placeItems: "center",
        background: "rgba(255,253,251,0.88)", boxShadow: C.raised, color: C.ink2,
      }}>
        <RotateCw size={18} />
      </div>
    </div>
  );
}

function FeedCard({ layer }: { layer: Layer }) {
  const { nail } = layer;
  const photo = nail.images[0];
  return (
    <article style={{
      position: "absolute", inset: 0, display: "grid", gridTemplateRows: "minmax(0,1fr) auto",
      background: C.surface, borderRadius: 22, padding: 6, gap: 8,
      boxShadow: "inset 0 0 0 1px rgba(72,48,36,0.09)",
      transform: `translate(${layer.x}px, ${layer.y}px) rotate(${layer.rot}deg) scale(${layer.scale})`,
      opacity: layer.op, zIndex: layer.z,
    }}>
      <div style={{ position: "relative", borderRadius: 16, overflow: "hidden", background: photo.color, minHeight: 0 }}>
        <Img src={staticFile(photo.src)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        {layer.badge && (
          <span style={{
            position: "absolute", left: 10, top: 10, display: "inline-flex", alignItems: "center", gap: 4,
            borderRadius: 999, padding: "4px 9px", background: "rgba(38,29,25,0.88)", color: C.stageInk,
            fontSize: 11, fontWeight: 600,
          }}>
            <X size={12} /> 不喜欢
          </span>
        )}
        {layer.stamp && (
          <div style={{
            position: "absolute", top: 14, left: layer.stamp.kind === "like" ? 14 : undefined, right: layer.stamp.kind === "dislike" ? 14 : undefined,
            padding: "7px 13px", display: "flex", alignItems: "center", gap: 5, borderRadius: 10,
            fontFamily: SERIF, fontWeight: 600, fontSize: 20, opacity: layer.stamp.op,
            background: layer.stamp.kind === "like" ? "rgba(252,236,239,0.92)" : "rgba(38,29,25,0.84)",
            color: layer.stamp.kind === "like" ? C.roseDeep : C.stageInk,
            boxShadow: "0 2px 12px rgba(0,0,0,0.14)",
          }}>
            {layer.stamp.kind === "like" ? <Heart size={18} fill="currentColor" /> : <X size={18} />}
            {layer.stamp.text}
          </div>
        )}
        <div style={{
          position: "absolute", left: 8, right: 8, bottom: 8, display: "flex", justifyContent: "space-between",
        }}>
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 6, height: 36, padding: "0 12px", borderRadius: 999,
            background: "rgba(38,29,25,0.88)", color: C.stageInk, fontSize: 12, fontWeight: 600,
          }}>
            <Images size={14} /> 原帖 {nail.count} 图
          </span>
          <span style={{
            width: 36, height: 36, borderRadius: 999, display: "grid", placeItems: "center",
            background: "rgba(38,29,25,0.88)", color: C.stageInk,
          }}>
            <ExternalLink size={14} />
          </span>
        </div>
      </div>
      <div style={{ padding: "0 8px 6px" }}>
        <h2 style={{
          margin: 0, fontFamily: SERIF, fontWeight: 600, fontSize: 20, whiteSpace: "nowrap",
          overflow: "hidden", textOverflow: "ellipsis",
        }}>{nail.title}</h2>
        <p style={{ margin: "3px 0 0", color: C.muted, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nail.cap}</p>
        <div style={{ display: "flex", gap: 4, marginTop: 6, overflow: "hidden" }}>
          {nail.tags.slice(0, 3).map((tag) => (
            <span key={tag} style={{ background: C.almond, color: C.ink2, borderRadius: 999, padding: "2px 7px", fontSize: 11, whiteSpace: "nowrap" }}>{tag}</span>
          ))}
        </div>
      </div>
    </article>
  );
}

export function FeedView({ feed, safari = false }: { feed: FeedState; safari?: boolean }) {
  const fraction = feed.recipe.includes("/");
  return (
    <div style={{
      position: "absolute", inset: 0, fontFamily: SANS, color: C.ink,
      background: "linear-gradient(#FBF6F1 24%, #F6EBE4)",
    }}>
      {!safari && <Status />}
      <Brand />
      <div style={{
        position: "absolute", left: CHIP.x, top: CHIP.y, height: CHIP.h, maxWidth: CHIP.w,
        borderRadius: 999, display: "flex", alignItems: "center", gap: 6, padding: "0 11px 0 9px",
        background: feed.recipeFlash > 0.2 ? C.roseSoft : "rgba(173,75,84,0.08)",
        color: C.roseDeep, fontWeight: 700, fontSize: 12,
        boxShadow: feed.recipeFlash > 0.05 ? `0 0 0 ${2 + feed.recipeFlash * 6}px rgba(173,75,84,${0.25 * feed.recipeFlash})` : undefined,
      }}>
        <Sparkles size={14} color={C.rose} />
        <span style={{ whiteSpace: "nowrap" }}>{fraction ? "审美配方" : feed.recipe}</span>
        {fraction && <small style={{ fontFamily: MONO, fontSize: 10, color: C.muted }}>{feed.recipe}</small>}
      </div>
      <WishButton count={feed.wish} scale={feed.wishScale} />
      <div style={{ position: "absolute", left: 12, top: safari ? 92 : 96, right: 12, bottom: safari ? 20 : 96, borderRadius: 22, overflow: "hidden" }}>
        {feed.layers.map((layer) => <FeedCard key={layer.nail.id + layer.z} layer={layer} />)}
      </div>
      {feed.hint && !safari && (
        <p style={{ position: "absolute", left: 0, right: 0, top: 786, margin: 0, textAlign: "center", color: C.muted, fontSize: 11 }}>
          ↑ 下一张　↓ 上一张　← 不喜欢　→ 喜欢
        </p>
      )}
      {!safari && <ModeDock index={0} />}
      {feed.recipeOpen > 0.01 && (
        <div style={{
          position: "absolute", inset: 0, background: `rgba(44,33,29,${0.48 * feed.recipeOpen})`,
          display: "grid", placeItems: "center", zIndex: 6,
        }}>
          <div style={{
            width: 318, borderRadius: 22, background: C.surface, padding: "20px 16px", boxShadow: C.raised,
            transform: `translateY(${(1 - feed.recipeOpen) * 24}px)`, opacity: feed.recipeOpen,
          }}>
            <h2 style={{ margin: 0, display: "flex", gap: 8, alignItems: "center", fontFamily: SERIF, fontSize: 22, fontWeight: 600 }}>
              <Sparkles size={20} color={C.rose} /> 我的审美配方
            </h2>
            <dl style={{ display: "grid", gap: 8, margin: "14px 0" }}>
              {[
                ["偏爱色系", ["裸粉豆沙", "芋泥灰紫"]],
                ["深浅与质感", ["奶透玉脂", "玻璃珠猫眼"]],
                ["理想甲型", ["短圆甲"]],
                ["心动工艺", ["细闪", "小珍珠"]],
              ].map(([name, values], index) => (
                <div key={name as string} style={{ display: "grid", gridTemplateColumns: "78px 1fr", gap: 6, alignItems: "center", opacity: feed.recipeOpen > 0.7 ? 1 : 0.4 + index * 0.1 }}>
                  <dt style={{ color: C.ink2, fontSize: 13 }}>{name as string}</dt>
                  <dd style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {(values as string[]).map((value) => (
                      <span key={value} style={{ padding: "3px 8px", borderRadius: 999, background: C.roseSoft, color: C.roseDeep, fontSize: 12 }}>{value}</span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
              <span style={ghostBtn}>换换口味</span>
              <span style={ghostBtn}>重置偏好</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ghostBtn: CSSProperties = {
  border: `1px solid ${C.mist}`, borderRadius: 999, padding: "8px 12px", fontSize: 13, fontWeight: 600, background: C.surface,
};

function NailCard({ nail, wish = false }: { nail: DemoNail; wish?: boolean }) {
  const photo = nail.images[0];
  return (
    <article style={{ background: C.surface, borderRadius: 16, border: `1px solid ${C.line}`, boxShadow: C.shadow, overflow: "hidden" }}>
      <div style={{ position: "relative", background: photo.color }}>
        <Img src={staticFile(photo.src)} style={{ width: "100%", height: 168, objectFit: "cover" }} />
        <span style={{
          position: "absolute", left: 8, bottom: 8, width: 30, height: 30, borderRadius: 999,
          display: "grid", placeItems: "center", background: "rgba(255,253,251,0.9)", color: wish ? C.roseDeep : C.ink,
        }}>
          <Heart size={14} fill={wish ? "currentColor" : "none"} />
        </span>
        <span style={{
          position: "absolute", right: 8, bottom: 8, width: 30, height: 30, borderRadius: 999,
          display: "grid", placeItems: "center", background: "rgba(255,253,251,0.92)", border: `1px solid ${C.line}`,
        }}>
          <ExternalLink size={13} />
        </span>
      </div>
      <div style={{ padding: "8px 8px 10px" }}>
        <h2 style={{
          margin: 0, fontFamily: SERIF, fontSize: 14, fontWeight: 600, lineHeight: 1.35,
          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
        }}>{nail.title}</h2>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
          <span style={{ display: "inline-flex", gap: 3 }}>{nail.palette.slice(0, 3).map((color) => <Swatch key={color} color={color} />)}</span>
          <span style={{ background: C.almond, color: C.ink2, borderRadius: 6, padding: "2px 5px", fontSize: 10 }}>{nail.tags[0]}</span>
        </div>
      </div>
    </article>
  );
}

const STYLE_PILLS = ["猫眼极光", "法式经典", "晕染水彩", "渐变腮红", "手绘插画", "碎钻闪粉", "极简纯色"];
const SHAPE_PILLS = ["短方圆", "短圆甲", "杏仁甲", "椭圆甲", "长芭蕾·梯形"];
const MOOD_PILLS = ["春夏清透", "秋冬氛围", "温柔通勤", "约会纯欲", "度假海岛"];

export function GalleryView({ gallery }: { gallery: GalleryState }) {
  const wished = gallery.mode === "wish";
  const cards = gallery.mode === "wish" ? WISH_NAILS
    : gallery.mode === "search" ? NAILS.filter((nail) => nail.title.includes("猫眼")).slice(0, 4)
    : gallery.mode === "filtered" ? [MEOW, FLOWER, NAILS[6], NAILS[9]]
    : BROWSE_NAILS.slice(0, 6);
  const pills = gallery.group === 0 ? STYLE_PILLS : gallery.group === 1 ? SHAPE_PILLS : MOOD_PILLS;
  const active = gallery.group === 0 ? "猫眼极光" : gallery.group === 1 ? "短圆甲" : "温柔通勤";
  const on = gallery.group === 0 ? gallery.style : gallery.group === 1 ? gallery.shape : gallery.mood;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.canvas, fontFamily: SANS, color: C.ink, overflow: "hidden" }}>
      <Status />
      <Brand />
      <div style={{
        position: "absolute", left: GALLERY_SEARCH.x, top: GALLERY_SEARCH.y, width: 40, height: 40, borderRadius: 999,
        display: "grid", placeItems: "center", color: gallery.search > 0.5 ? C.roseDeep : C.ink2,
        background: gallery.search > 0.5 ? C.roseSoft : "transparent",
      }}><Search size={18} /></div>
      <div style={{
        position: "absolute", left: GALLERY_FILTER.x, top: GALLERY_FILTER.y, width: 40, height: 40, borderRadius: 999,
        display: "grid", placeItems: "center", color: gallery.style ? C.roseDeep : C.ink2,
        background: gallery.style ? C.roseSoft : "transparent",
      }}><SlidersHorizontal size={18} /></div>
      <WishButton count={gallery.wish} active={wished} scale={1} />
      <div style={{
        position: "absolute", left: 16, right: 16, top: gallery.search > 0.5 ? 92 : 86, height: gallery.search,
        overflow: "hidden", opacity: gallery.search,
      }}>
        <div style={{
          height: 40, borderRadius: 999, background: C.almond, display: "flex", alignItems: "center", gap: 8, padding: "0 12px",
          boxShadow: "inset 0 0 0 1px rgba(92,64,50,0.09)", color: C.ink,
        }}>
          <Search size={16} color={C.ink2} />
          <span>{gallery.query || "搜索美甲"}</span>
        </div>
      </div>
      <div style={{
        position: "absolute", left: 12, right: 12, top: 132, bottom: 88,
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignContent: "start",
        transform: `translateY(${(1 - gallery.enter) * 16 - gallery.scroll}px)`, opacity: 0.4 + gallery.enter * 0.6,
      }}>
        {cards.map((nail) => <NailCard key={nail.id} nail={nail} wish={wished} />)}
      </div>
      <ModeDock index={1} />
      {gallery.filter > 0.02 && (
        <div style={{
          position: "absolute", left: 0, right: 0, bottom: 0, height: 470, background: C.surface,
          borderRadius: "22px 22px 0 0", padding: "14px 16px 18px",
          transform: `translateY(${(1 - gallery.filter) * 80}px)`,
          boxShadow: C.raised, zIndex: 5,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22 }}>筛选</h2>
            <span style={{ width: 36, height: 36, borderRadius: 999, display: "grid", placeItems: "center", border: `1px solid ${C.line}` }}><X size={16} /></span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4, padding: 4, borderRadius: 999, background: C.almond, marginTop: 12 }}>
            {["工艺与风格", "甲型与长度", "季节与氛围"].map((label, index) => (
              <div key={label} style={{
                minHeight: 40, borderRadius: 999, display: "grid", placeItems: "center", textAlign: "center",
                fontSize: 11, fontWeight: 700, color: gallery.group === index ? C.roseDeep : C.ink2,
                background: gallery.group === index ? C.surface : "transparent",
                boxShadow: gallery.group === index ? C.shadow : undefined,
              }}>{label}</div>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
            {pills.map((pill) => {
              const pressed = on && pill === active;
              return (
                <span key={pill} style={{
                  minHeight: 36, padding: "0 12px", borderRadius: 999, display: "inline-flex", alignItems: "center",
                  background: pressed ? C.roseSoft : C.almond, color: pressed ? C.roseDeep : C.ink2,
                  border: pressed ? "1px solid rgba(173,75,84,0.25)" : "1px solid transparent", fontSize: 13, fontWeight: 600,
                }}>{pill}</span>
              );
            })}
          </div>
          <div style={{ position: "absolute", left: 16, right: 16, bottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
            <span style={{ color: C.roseDeep, fontWeight: 600 }}>清空筛选</span>
            <span style={{ background: C.rose, color: C.surface, borderRadius: 999, padding: "10px 16px", fontWeight: 700 }}>查看结果</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function DetailView({ detail }: { detail: DetailState }) {
  const images = FLOWER.images;
  const image = images[Math.min(detail.index, images.length - 1)];
  return (
    <div style={{
      position: "absolute", inset: 0, background: C.canvas, fontFamily: SANS, color: C.ink,
      transform: `translateY(${(1 - detail.open) * 40}px)`, opacity: 0.3 + detail.open * 0.7,
    }}>
      <Status />
      <div style={{ position: "absolute", left: 10, right: 10, top: 40, height: 430, borderRadius: 16, overflow: "hidden", background: C.almond }}>
        <Img src={staticFile(image.src)} style={{
          width: "100%", height: "100%", objectFit: "contain",
          transform: `scale(${detail.zoom})`, transformOrigin: "50% 45%",
        }} />
        <span style={{
          position: "absolute", top: 12, right: 8, width: 40, height: 40, borderRadius: 999,
          display: "grid", placeItems: "center", background: C.surface, border: `1px solid ${C.line}`,
        }}><X size={18} /></span>
      </div>
      <div style={{ position: "absolute", left: 12, right: 12, top: 480, display: "flex", gap: 6 }}>
        {images.map((item, index) => (
          <div key={item.src} style={{
            width: 48, height: 48, borderRadius: 10, padding: 2, overflow: "hidden",
            border: `2px solid ${index === detail.index ? C.rose : "transparent"}`,
          }}>
            <Img src={staticFile(item.src)} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 6 }} />
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: 18, right: 18, top: 546 }}>
        <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22, fontWeight: 600 }}>{FLOWER.title}</h2>
        <p style={{ margin: "6px 0 0", color: C.muted, fontSize: 13 }}>{FLOWER.cap}</p>
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          {FLOWER.tags.map((tag) => (
            <span key={tag} style={{ background: C.almond, color: C.ink2, borderRadius: 999, padding: "3px 8px", fontSize: 12 }}>{tag}</span>
          ))}
        </div>
      </div>
      <div style={{ position: "absolute", left: 18, top: 662, display: "flex", gap: 8 }}>
        {FLOWER.palette.map((color) => {
          const hot = color === "#E2C9B9";
          return (
            <div key={color} style={{
              width: hot ? PALETTE_TILE.w : 100, minHeight: 74, borderRadius: 10, background: C.almond,
              display: "grid", justifyItems: "center", alignContent: "center", gap: 6,
              boxShadow: hot && detail.toast > 0 ? `0 0 0 2px ${C.rose}` : undefined,
            }}>
              <Swatch color={color} large />
              <span style={{ fontFamily: MONO, fontSize: 12 }}>{color}</span>
            </div>
          );
        })}
      </div>
      <div style={{
        position: "absolute", left: SOURCE_C.x - 78, top: SOURCE_C.y - 18, color: C.roseDeep, fontWeight: 700, fontSize: 14,
        display: "flex", alignItems: "center", gap: 4,
        boxShadow: detail.source ? `0 0 0 2px ${C.rose}` : undefined, borderRadius: 999, padding: "6px 8px",
      }}>
        小红书原帖 <ExternalLink size={15} />
      </div>
      {detail.toast > 0.05 && (
        <div style={{
          position: "absolute", left: 70, right: 70, bottom: 36, borderRadius: 999, padding: "10px 14px",
          background: C.ink, color: C.surface, display: "flex", justifyContent: "center", alignItems: "center", gap: 6,
          opacity: detail.toast, fontSize: 13,
        }}>
          <Check size={14} /> 已复制 #E2C9B9
        </div>
      )}
      <span style={{ position: "absolute", left: PALETTE_C.x, top: PALETTE_C.y, width: 1, height: 1 }} />
    </div>
  );
}

export const screenFrame = { width: SW, height: SH };
