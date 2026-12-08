import type { ReactNode } from "react";
import { SH, SW } from "../layout";
import type { Scene } from "../scene";
import { PHONE_H, PHONE_W } from "../scene";

export function PhoneMockup({ scene, children }: { scene: Scene; children: ReactNode }) {
  const { scale, focusX, focusY } = scene.camera;
  const tx = SW / 2 - focusX * scale;
  const ty = SH / 2 - focusY * scale;
  const left = (1920 - PHONE_W) / 2 + scene.phone.x;
  const top = 16 + scene.phone.y;
  const spot = scene.spotlight;
  const cursor = scene.cursor;
  return (
    <div style={{
      position: "absolute",
      left, top, width: PHONE_W, height: PHONE_H,
      opacity: scene.phone.op,
      transform: `scale(${Math.max(scene.phone.scale, 0.001)})`,
      transformOrigin: "50% 40%",
      borderRadius: 54,
      padding: 11,
      background: "linear-gradient(160deg, #6a5148 0%, #2a211e 42%, #161210 100%)",
      boxShadow: "0 30px 70px rgba(44,33,29,0.28), inset 0 0 0 1.5px rgba(232, 196, 184, 0.45)",
    }}>
      <div style={{
        position: "relative", width: SW, height: SH, borderRadius: 42, overflow: "hidden",
        background: "#FBF6F1",
      }}>
        <div style={{
          width: SW, height: SH,
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
          transformOrigin: "0 0",
          position: "absolute", inset: 0,
        }}>
          {children}
          {spot && spot.op > 0.02 && (
            <div style={{
              position: "absolute",
              left: spot.x - 8, top: spot.y - 8, width: spot.w + 16, height: spot.h + 16,
              borderRadius: spot.r,
              boxShadow: `0 0 0 9999px rgba(27,21,19,${0.58 * spot.op})`,
              border: `2px solid rgba(252,236,239,${0.9 * spot.op})`,
              pointerEvents: "none",
            }} />
          )}
          {cursor && cursor.op > 0.02 && (
            <svg style={{ position: "absolute", inset: 0, width: SW, height: SH, pointerEvents: "none" }}>
              {cursor.trail.length > 1 && (
                <polyline
                  points={cursor.trail.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none" stroke="rgba(173,75,84,0.45)" strokeWidth="5" strokeLinecap="round"
                />
              )}
            </svg>
          )}
          {cursor && cursor.op > 0.02 && (
            <div style={{ position: "absolute", left: cursor.x - 17, top: cursor.y - 17, width: 34, height: 34, pointerEvents: "none" }}>
              {cursor.ripple >= 0 && [0, 1].map((ring) => (
                <div key={ring} style={{
                  position: "absolute", inset: 0, borderRadius: 999, border: "2px solid #AD4B54",
                  opacity: (1 - cursor.ripple) * 0.75,
                  transform: `scale(${0.6 + cursor.ripple * 1.6 + ring * 0.25})`,
                }} />
              ))}
              <div style={{
                width: 34, height: 34, borderRadius: 999,
                background: "rgba(173,75,84,0.24)",
                border: "2px solid #AD4B54",
                boxShadow: "inset 0 0 8px rgba(255,255,255,0.8)",
                transform: `scale(${cursor.press ? 0.84 : 1})`,
              }} />
            </div>
          )}
        </div>
        <div style={{
          position: "absolute", left: (SW - 118) / 2, top: 10, width: 118, height: 34,
          borderRadius: 20, background: "#0E0C0B", zIndex: 5, pointerEvents: "none",
        }} />
      </div>
    </div>
  );
}
