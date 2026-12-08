import { useCurrentFrame } from "remotion";
import type { JiangMood, LuMood } from "../scene";
import { C } from "../theme";

const skin = "#F6D0BE";
const hair = "#2C1E1C";
const dress = "#F7E6D6";
const blush = "#F0A59A";

function useLife() {
  const frame = useCurrentFrame();
  const blinkWindow = frame % 170;
  const blink = blinkWindow > 160 ? 0.12 : 1;
  const breath = Math.sin(frame / 22) * 2;
  return { frame, blink, breath };
}

function BouquetMark() {
  return (
    <g>
      <path d="M18 54c6 8 14 6 16-2" stroke="#6F8F58" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M34 52c5 10 14 7 13-3" stroke="#7FA56A" strokeWidth="3" fill="none" strokeLinecap="round" />
      <ellipse cx="14" cy="28" rx="11" ry="6" fill="#8EAE6C" transform="rotate(-28 14 28)" />
      <circle cx="18" cy="20" r="11" fill="#F4B7C2" />
      <circle cx="33" cy="14" r="12" fill="#E07D8C" />
      <circle cx="46" cy="22" r="10" fill="#F7D0CB" />
      <circle cx="33" cy="14" r="3" fill="#F8E7C9" />
    </g>
  );
}

export function JiangYike({ mood }: { mood: JiangMood }) {
  const { frame, blink, breath } = useLife();
  const ahoge = (mood === "shocked_blush" || mood === "star_eyes" || mood === "clap" ? 18 : mood === "stressed" ? -6 : 8)
    + Math.sin(frame / 8) * 3;
  const blushOp = mood === "shocked_blush" || mood === "holding_bouquet" || mood === "star_eyes" ? 0.85 : 0.4;
  const lean = mood === "curious" ? -6 : 0;
  return (
    <svg width="400" height="620" viewBox="0 0 400 640" style={{ overflow: "visible" }}>
      <g transform={`translate(0 ${breath}) rotate(${lean} 200 340)`}>
        <ellipse cx="200" cy="600" rx="100" ry="16" fill="rgba(44,33,29,0.13)" />
        <path d="M78 210 C58 120 120 58 200 54 C292 48 352 130 330 240 C318 430 286 560 250 600 H150 C112 560 86 430 78 240Z" fill={hair} />
        <path d="M118 250 C70 300 78 470 120 590 H280 C322 470 330 300 282 250 C250 286 150 286 118 250Z" fill={dress} />
        <path d="M168 248c10 26 54 26 64 0" fill="#F3D7C6" />
        <path d="M86 286c-36 18-48 70-18 108 10-30 34-40 52-30" fill={skin} />
        <path d="M314 286c36 18 48 70 18 108-10-30-34-40-52-30" fill={skin} />
        <ellipse cx="78" cy="392" rx="18" ry="14" fill={skin} />
        <ellipse cx="322" cy="392" rx="18" ry="14" fill={skin} />
        {mood === "stressed" && (
          <g>
            <rect x="176" y="360" width="48" height="78" rx="8" fill="#1A1C22" />
            <rect x="180" y="366" width="40" height="58" rx="4" fill={frame % 20 < 10 ? "#E7F0FA" : "#C5D4E6"} />
          </g>
        )}
        {mood === "clap" && (
          <g>
            <ellipse cx="176" cy="390" rx="20" ry="14" fill={skin} />
            <ellipse cx="206" cy="384" rx="20" ry="14" fill={skin} />
          </g>
        )}
        <ellipse cx="200" cy="176" rx="78" ry="86" fill={skin} />
        <path d="M126 168 C132 96 168 70 206 72 C250 74 292 112 286 168 C250 132 160 128 126 168Z" fill={hair} />
        <path d="M132 176c22 22 36 8 42-16" fill={hair} />
        <path d="M250 150c10 26 28 30 42 8" fill={hair} />
        <ellipse cx="276" cy="188" rx="14" ry="18" fill="#E8B39A" />
        <circle cx="286" cy="180" r="6" fill="#FFF9F3" stroke="#E6D5C8" />
        <g transform={`rotate(${ahoge} 206 70)`}>
          <path d="M206 92 C214 48 236 36 228 18" stroke={hair} strokeWidth="8" fill="none" strokeLinecap="round" />
        </g>
        <ellipse cx="156" cy="196" rx="18" ry="10" fill={blush} opacity={blushOp} />
        <ellipse cx="244" cy="196" rx="18" ry="10" fill={blush} opacity={blushOp} />
        {mood === "stressed" ? (
          <g fill="none" stroke={hair} strokeWidth="2.4">
            <path d="M146 168c6-8 14-8 18 2 4-10 12-8 16 2" />
            <path d="M214 168c6-8 14-8 18 2 4-10 12-8 16 2" />
          </g>
        ) : (
          <>
            {[164, 236].map((cx) => (
              <g key={cx}>
                <ellipse cx={cx} cy="172" rx="14" ry={9 * blink} fill="#fff" />
                {mood === "star_eyes" || mood === "clap" ? (
                  <polygon points={`${cx},162 ${cx + 4},170 ${cx + 11},170 ${cx + 5},175 ${cx + 7},184 ${cx},178 ${cx - 7},184 ${cx - 5},175 ${cx - 11},170 ${cx - 4},170`} fill="#E2B657" />
                ) : (
                  <ellipse cx={cx + (mood === "curious" ? -2 : 1)} cy="174" rx="5.2" ry={5.5 * blink} fill="#3A2A26" />
                )}
                {blink > 0.5 && <ellipse cx={cx - 4} cy="168" rx="2.4" ry="1.5" fill="#fff" />}
              </g>
            ))}
          </>
        )}
        {mood === "wow" && <ellipse cx="200" cy="206" rx="8" ry="9" fill="#C46A6A" />}
        {mood === "stressed" ? (
          <path d="M176 214c10 6 28 6 40 0" stroke="#C98480" strokeWidth="3" fill="none" strokeLinecap="round" />
        ) : mood === "pout" ? (
          <path d="M174 216c14 2 32-2 44-8" stroke="#C98480" strokeWidth="3" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M170 206c16 18 40 18 56 0" stroke="#C56B72" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        )}
        {mood === "stressed" && (
          <g>
            <ellipse cx="86" cy="120" rx="34" ry="18" fill="#8D8682" />
            <ellipse cx="324" cy="108" rx="30" ry="16" fill="#8D8682" />
            <text x="70" y="125" fontSize="14" fill="#fff">#?</text>
          </g>
        )}
      </g>
    </svg>
  );
}

export function LuYijie({ mood }: { mood: LuMood }) {
  const { frame, blink, breath } = useLife();
  const ear = mood === "shy_blush" || mood === "giving_bouquet" ? 1 : 0.2;
  const float = Math.sin(frame / 10) * 4;
  return (
    <svg width="400" height="620" viewBox="0 0 400 640" style={{ overflow: "visible" }}>
      <g transform={`translate(0 ${breath})`}>
        <ellipse cx="200" cy="600" rx="96" ry="16" fill="rgba(44,33,29,0.13)" />
        <path d="M132 268 C96 340 112 500 146 590 H254 C286 500 300 340 268 268 C236 300 164 300 132 268Z" fill="#FFF8F3" />
        <path d="M118 250 C96 300 100 470 128 590 H156 C140 460 150 320 168 268Z" fill="#E6D3C3" />
        <path d="M282 250 C304 300 300 470 272 590 H244 C260 460 250 320 232 268Z" fill="#E4CFBE" />
        <circle cx="150" cy="318" r="6" fill={C.rose} />
        {mood === "explaining" && <path d="M286 330 C340 300 372 250 390 214" stroke={skin} strokeWidth="18" fill="none" strokeLinecap="round" />}
        {mood === "indulgent_shrug" && (
          <g fill="none" stroke={skin} strokeWidth="18" strokeLinecap="round">
            <path d="M120 300 C80 310 70 350 108 362" />
            <path d="M280 300 C324 308 336 348 300 362" />
          </g>
        )}
        <ellipse cx="200" cy="178" rx="74" ry="82" fill={skin} />
        <path d="M128 150 C136 78 250 70 286 150 C250 118 160 116 128 154Z" fill={hair} />
        <path d="M126 168 C150 196 176 186 190 160" fill={hair} />
        <path d="M214 158 C236 188 268 190 286 162" fill={hair} />
        <ellipse cx="128" cy="190" rx="12" ry="16" fill="#EA939B" opacity={ear} />
        <ellipse cx="274" cy="190" rx="12" ry="16" fill="#EA939B" opacity={ear} />
        <ellipse cx="158" cy="200" rx="15" ry="8" fill={blush} opacity={0.25 + ear * 0.45} />
        <ellipse cx="246" cy="200" rx="15" ry="8" fill={blush} opacity={0.25 + ear * 0.45} />
        {[164, 236].map((cx) => (
          <g key={cx}>
            <ellipse cx={cx} cy="174" rx="13" ry={8.5 * blink} fill="#fff" />
            <ellipse cx={cx + 2} cy="176" rx="5" ry={5.2 * blink} fill="#3A2A26" />
            {blink > 0.5 && <ellipse cx={cx - 3} cy="170" rx="2" ry="1.3" fill="#fff" />}
          </g>
        ))}
        <path d="M176 210c14 12 34 12 48 0" stroke="#C98480" strokeWidth="3" fill="none" strokeLinecap="round" />
        {(mood === "shy_blush" || mood === "giving_bouquet") && (
          <g transform={`translate(250 ${78 + float})`}>
            <path d="M8 12c0-7 9-9 9 0 0-9 9-7 9 0 0 8-9 14-9 14S8 20 8 12z" fill={C.rose} />
          </g>
        )}
      </g>
    </svg>
  );
}

export function TravelBouquet({ progress }: { progress: number }) {
  const x = 500 + progress * 700;
  const y = 470 - Math.sin(progress * Math.PI) * 24;
  return (
    <svg width="140" height="120" style={{ position: "absolute", left: x, top: y, overflow: "visible" }}>
      <g transform="scale(1.6)">
        <BouquetMark />
      </g>
    </svg>
  );
}
