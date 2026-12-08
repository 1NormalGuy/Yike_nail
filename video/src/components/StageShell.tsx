import { Img, staticFile, useCurrentFrame } from "remotion";
import type { Scene } from "../scene";
import { C, SANS, SERIF } from "../theme";

function Bubble({ text, name, align }: { text: string; name: string; align: "left" | "right" }) {
  return (
    <div style={{
      maxWidth: 340, background: C.surface, border: `1px solid ${C.mist}`, borderRadius: 16,
      padding: "10px 12px 12px", boxShadow: C.shadow, color: C.ink, fontFamily: SANS, fontSize: 15, lineHeight: 1.45,
    }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.rose, marginBottom: 4, textAlign: align }}>{name}</div>
      {text}
    </div>
  );
}

export function StageBackdrop({ scene }: { scene: Scene }) {
  const frame = useCurrentFrame();
  return (
    <>
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 68% 42%, #2a211c 0%, ${C.dark} 58%)` }} />
      <div style={{
        position: "absolute", inset: 0, opacity: scene.warm,
        background: "linear-gradient(180deg, #F7EFE8 0%, #F4EAE1 46%, #EFE3D8 100%)",
      }} />
      {scene.warm > 0.02 && scene.warm < 0.98 && (
        <div style={{
          position: "absolute", top: -40, bottom: -40, width: 280,
          left: -300 + scene.warm * 2300,
          background: "linear-gradient(90deg, transparent, rgba(255,214,214,0.55), rgba(255,248,244,0.2), transparent)",
        }} />
      )}
      {scene.warm < 0.85 && (
        <div style={{
          position: "absolute", left: scene.jiang.x - 120, top: scene.jiang.y - 460, width: 280, height: 320,
          background: "radial-gradient(circle, rgba(214,226,242,0.28), transparent 68%)",
          opacity: 1 - scene.warm,
        }} />
      )}
      {scene.pains.map((pain) => pain.op > 0.02 && (
        <div key={pain.text} style={{
          position: "absolute", left: pain.x, top: pain.y + Math.sin((frame + pain.x) / 8) * 3,
          background: pain.text === "全是广告" ? "#F6D5D8" : "#F4F1EE", color: C.ink,
          borderRadius: 16, padding: "8px 12px", fontFamily: SANS, fontWeight: 700, fontSize: 15,
          opacity: pain.op, boxShadow: C.shadow,
        }}>{pain.text}</div>
      ))}
      {scene.sigh > 0.02 && (
        <div style={{
          position: "absolute", left: scene.jiang.x + 40, top: scene.jiang.y - 430 - scene.sigh * 30,
          color: "rgba(255,255,255,0.8)", fontFamily: SANS, fontSize: 28, opacity: scene.sigh,
        }}>呼——</div>
      )}
      {scene.chips.map((chip) => chip.op > 0.02 && (
        <div key={chip.text} style={{
          position: "absolute", left: 48, top: chip.y, opacity: chip.op,
          background: C.surface, color: C.ink, borderRadius: 999, padding: "8px 14px",
          fontFamily: SANS, fontWeight: 700, fontSize: 16, boxShadow: C.raised,
          transform: `translateY(${(1 - chip.op) * 10}px)`,
        }}>{chip.text}</div>
      ))}
    </>
  );
}

export function Dialogue({ scene }: { scene: Scene }) {
  return (
    <>
      {scene.luLine && scene.lu.op > 0.4 && (
        <div style={{ position: "absolute", left: 36, top: 48, width: 360 }}>
          <Bubble text={scene.luLine} name="陆一杰" align="left" />
        </div>
      )}
      {scene.jiangLine && scene.jiang.op > 0.4 && (
        <div style={{ position: "absolute", right: 36, top: 48, width: 360 }}>
          <Bubble text={scene.jiangLine} name="蒋亦可" align="right" />
        </div>
      )}
    </>
  );
}

export function Callout({ scene }: { scene: Scene }) {
  const frame = useCurrentFrame();
  if (!scene.callout || scene.end > 0.4) return null;
  const edge = [300, 540, 840, 1140, 1350, 1560, 1770, 2040, 2310, 2580, 3000, 3360, 3660, 4080, 4290];
  let opacity = 1;
  for (const boundary of edge) {
    const distance = Math.abs(frame - boundary);
    if (distance < 8) opacity = Math.min(opacity, distance / 8);
  }
  const parts = scene.accent && scene.callout.includes(scene.accent)
    ? scene.callout.split(scene.accent)
    : [scene.callout];
  return (
    <div style={{
      position: "absolute", left: 0, right: 0, bottom: 18, display: "flex", justifyContent: "center",
      opacity, pointerEvents: "none",
    }}>
      <div style={{
        maxWidth: 760, background: "rgba(255,253,251,0.94)", border: `1px solid ${C.mist}`,
        borderRadius: 999, padding: "10px 22px", fontFamily: SERIF, fontWeight: 600, fontSize: 26,
        color: C.ink, boxShadow: C.raised, letterSpacing: -0.3,
      }}>
        {parts.length === 2 ? <>{parts[0]}<span style={{ color: C.rose }}>{scene.accent}</span>{parts[1]}</> : scene.callout}
      </div>
    </div>
  );
}

export function EndCard({ progress }: { progress: number }) {
  return (
    <div style={{
      position: "absolute", inset: 0, background: C.canvas, opacity: progress,
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14,
      fontFamily: SANS,
    }}>
      <Img src={staticFile("icons/apple-touch-icon.png")} style={{
        width: 168, height: 168, borderRadius: 36, objectFit: "cover",
        transform: `translateY(${(1 - progress) * 16}px)`,
        boxShadow: "0 16px 40px rgba(173,75,84,0.18)",
      }} />
      <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 72, letterSpacing: -1.5, color: C.ink }}>Yike Nail</div>
      <div style={{ fontSize: 22, color: C.ink2 }}>只属于蒋亦可的美甲灵感馆</div>
      <div style={{
        marginTop: 18, background: C.roseSoft, color: C.roseDeep, borderRadius: 999, padding: "12px 22px",
        fontWeight: 700, fontSize: 18,
      }}>
        Safari 打开 1normalguy.github.io/Yike_nail · 分享 → 添加到主屏幕
      </div>
    </div>
  );
}

export function HeartDrift({ amount }: { amount: number }) {
  const frame = useCurrentFrame();
  if (amount <= 0.02) return null;
  return (
    <>
      {Array.from({ length: 8 }, (_, index) => {
        const life = ((frame + index * 17) % 80) / 80;
        return (
          <div key={index} style={{
            position: "absolute",
            left: 860 + Math.sin(index * 1.7) * 220,
            top: 700 - life * 260,
            color: C.rose, opacity: amount * (1 - life), fontSize: 16 + (index % 3) * 8,
          }}>♥</div>
        );
      })}
    </>
  );
}
