import { Img, staticFile } from "remotion";
import { ADD_BTN_C, ADD_ROW, CONFIRM_ICON, HOME_ICON, SHARE_C, SH, SW } from "../layout";
import type { FeedState, HomeState } from "../scene";
import { C, SANS, SERIF } from "../theme";
import { FeedView } from "./YikeNailViews";

function IconShare() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#007AFF" strokeWidth="1.8">
      <path d="M12 16V4" strokeLinecap="round" />
      <path d="M7 8l5-5 5 5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="5" y="10" width="14" height="10" rx="2" />
    </svg>
  );
}

export function SafariChrome({ feed, sheet }: { feed: FeedState; sheet: number }) {
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: SANS }}>
      <FeedView feed={feed} safari />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 54, background: "rgba(251,246,241,0.92)" }} />
      <div style={{ position: "absolute", left: 70, right: 70, top: 18, textAlign: "center", fontWeight: 700, fontSize: 13, color: C.ink }}>9:41</div>
      <div style={{
        position: "absolute", left: 18, right: 18, top: 748, height: 44, borderRadius: 14,
        background: "rgba(255,253,251,0.94)", display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "0 12px", boxShadow: "0 6px 18px rgba(44,33,29,0.08)", color: C.ink, fontSize: 13,
      }}>
        <span style={{ fontWeight: 600 }}>1normalguy.github.io</span>
        <span style={{ color: "#007AFF", fontSize: 16 }}>↻</span>
      </div>
      <div style={{
        position: "absolute", left: 0, right: 0, bottom: 0, height: 88,
        background: "rgba(246,246,247,0.96)", borderTop: "1px solid rgba(0,0,0,0.06)",
        display: "flex", justifyContent: "space-around", alignItems: "center", paddingBottom: 14, color: "#007AFF",
      }}>
        <span style={{ fontSize: 26 }}>‹</span>
        <span style={{ fontSize: 26, opacity: 0.35 }}>›</span>
        <span style={{ position: "absolute", left: SHARE_C.x - 16, top: 18 }}><IconShare /></span>
        <span style={{ fontSize: 18 }}>📖</span>
        <span style={{ width: 22, height: 22, borderRadius: 5, border: "1.6px solid #007AFF", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>2</span>
      </div>
      {sheet > 0.01 && (
        <div style={{
          position: "absolute", left: 0, right: 0, bottom: 0, height: 520,
          background: "rgba(242,242,247,0.97)", borderRadius: "18px 18px 0 0",
          transform: `translateY(${(1 - sheet) * 540}px)`, boxShadow: "0 -12px 40px rgba(0,0,0,0.18)",
          fontFamily: SANS, color: "#1c1c1e",
        }}>
          <div style={{ width: 40, height: 5, borderRadius: 99, background: "#d1d1d6", margin: "8px auto" }} />
          <div style={{ margin: "8px 16px", background: "#fff", borderRadius: 14, padding: 10, display: "flex", gap: 10, alignItems: "center" }}>
            <Img src={staticFile("icons/apple-touch-icon.png")} style={{ width: 42, height: 42, borderRadius: 10, objectFit: "cover" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Yike Nail · 美甲灵感库</div>
              <div style={{ color: "#8e8e93", fontSize: 12 }}>1normalguy.github.io</div>
            </div>
          </div>
          <div style={{
            position: "absolute", left: ADD_ROW.x, top: ADD_ROW.y - (SH - 520), width: ADD_ROW.w, height: ADD_ROW.h,
            background: "#fff", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "0 14px", fontSize: 16,
          }}>
            <span>添加到主屏幕</span>
            <span style={{ width: 26, height: 26, borderRadius: 6, border: "1.5px solid #1c1c1e", display: "grid", placeItems: "center", fontSize: 16 }}>+</span>
          </div>
          <div style={{ margin: "210px 16px 0", background: "#fff", borderRadius: 12, overflow: "hidden" }}>
            {["拷贝", "加入阅读列表", "添加书签"].map((row) => (
              <div key={row} style={{ padding: "12px 14px", borderTop: "1px solid #eee", fontSize: 16 }}>{row}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function AddConfirm({ enter }: { enter: number }) {
  return (
    <div style={{
      position: "absolute", inset: 0, background: "#F2F2F7", fontFamily: SANS, color: "#1c1c1e",
      opacity: enter, transform: `translateY(${(1 - enter) * 18}px)`,
    }}>
      <div style={{ position: "absolute", left: 18, top: ADD_BTN_C.y - 12, color: "#007AFF", fontSize: 17 }}>取消</div>
      <div style={{ position: "absolute", left: 118, top: ADD_BTN_C.y - 12, fontWeight: 700, fontSize: 16 }}>添加到主屏幕</div>
      <div style={{ position: "absolute", left: ADD_BTN_C.x - 22, top: ADD_BTN_C.y - 12, color: "#007AFF", fontWeight: 700, fontSize: 17 }}>添加</div>
      <div style={{
        position: "absolute", left: 24, right: 24, top: 150, height: 132, background: "#fff", borderRadius: 18,
        boxShadow: "0 10px 28px rgba(0,0,0,0.05)",
      }}>
        <Img src={staticFile("icons/apple-touch-icon.png")} style={{
          position: "absolute", left: 18, top: 24, width: 84, height: 84, borderRadius: 20, objectFit: "cover",
        }} />
        <div style={{ position: "absolute", left: 118, top: 36, right: 12 }}>
          <div style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 600 }}>Yike Nail</div>
          <div style={{ color: "#8e8e93", fontSize: 12, marginTop: 6 }}>1normalguy.github.io/Yike_nail</div>
        </div>
      </div>
    </div>
  );
}

const GHOSTS = [
  ["信息", "#34C759"], ["日历", "#FF3B30"], ["照片", "#FFCC00"], ["相机", "#8E8E93"],
  ["时钟", "#1C1C1E"], ["备忘录", "#FFD60A"], ["设置", "#8E8E93"], ["地图", "#34C759"],
];

export function HomeScreen({ home, feed }: { home: HomeState; feed: FeedState }) {
  const open = home.open;
  const iconScale = 0.82 + home.land * 0.18;
  const iconY = (1 - home.land) * 70;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "linear-gradient(180deg, #E7C8B4, #F6E6DA 45%, #EAD3C4)" }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.45), transparent 40%)" }} />
      <div style={{ position: "absolute", top: 22, left: 22, color: "#3a2a26", fontFamily: SANS, fontWeight: 700 }}>9:41</div>
      <div style={{ position: "absolute", inset: 0, opacity: 1 - open, pointerEvents: "none" }}>
        {GHOSTS.map((ghost, index) => {
          const col = index % 4;
          const row = Math.floor(index / 4);
          const x = 28 + col * 96;
          const y = 88 + row * 108;
          return (
            <div key={ghost[0]} style={{ position: "absolute", left: x, top: y, width: 68, textAlign: "center", opacity: 0.38, filter: "blur(0.4px)" }}>
              <div style={{ width: 62, height: 62, margin: "0 auto", borderRadius: 16, background: ghost[1] }} />
              <div style={{ marginTop: 4, fontSize: 11, color: "#3a2a26", fontFamily: SANS }}>{ghost[0]}</div>
            </div>
          );
        })}
        <div style={{
          position: "absolute", left: HOME_ICON.x, top: HOME_ICON.y + iconY, width: HOME_ICON.w, textAlign: "center",
          transform: `scale(${iconScale * (home.press ? 0.9 : 1)})`, transformOrigin: "50% 30%",
        }}>
          <Img src={staticFile("icons/apple-touch-icon.png")} style={{
            width: HOME_ICON.w, height: HOME_ICON.h, borderRadius: 18, objectFit: "cover",
            boxShadow: "0 10px 18px rgba(90,40,40,0.2)",
          }} />
          <div style={{ marginTop: 5, fontSize: 12, fontWeight: 650, color: "#3a2a26", fontFamily: SANS }}>Yike Nail</div>
          {home.land > 0.8 && [0, 1, 2, 3].map((spark) => (
            <span key={spark} style={{
              position: "absolute", left: 20 + spark * 14, top: -6 - (spark % 2) * 8, color: "#fff", fontSize: 10, opacity: 1 - (home.land - 0.8) / 0.3,
            }}>✦</span>
          ))}
        </div>
      </div>
      {open > 0.001 && (
        <div style={{
          position: "absolute", inset: 0,
          transform: `scale(${0.16 + open * 0.84})`,
          transformOrigin: `${HOME_ICON.x + HOME_ICON.w / 2}px ${HOME_ICON.y + HOME_ICON.h / 2}px`,
          borderRadius: 28, overflow: "hidden",
        }}>
          <FeedView feed={{ ...feed, hint: false, recipeOpen: 0 }} />
        </div>
      )}
    </div>
  );
}

export const safariSize = { SW, SH };
