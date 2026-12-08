import { cancelRender, continueRender, delayRender } from "remotion";
import { useEffect, useState } from "react";
import "@fontsource/noto-serif-sc/600.css";
import "@fontsource/noto-sans-sc/400.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/500.css";

export const C = {
  dark: "#14100F",
  darkSoft: "#1B1513",
  stage: "#F4EAE1",
  stageDeep: "#EFE3D8",
  canvas: "#FBF6F1",
  canvasEnd: "#F6EBE4",
  surface: "#FFFDFB",
  almond: "#F4EAE1",
  ink: "#2C211D",
  ink2: "#6B5B53",
  muted: "#76655C",
  line: "rgba(92, 64, 50, 0.09)",
  mist: "#E8DDD3",
  rose: "#AD4B54",
  roseDeep: "#8A333B",
  roseSoft: "#FCECEF",
  stageInk: "#FAF4EE",
  success: "#3E6E53",
  ios: "#007AFF",
  shadow: "0 1px 2px rgba(72,48,36,0.04), 0 8px 24px -8px rgba(72,48,36,0.07)",
  raised: "0 2px 4px rgba(72,48,36,0.05), 0 14px 32px -10px rgba(72,48,36,0.12)",
};

export const SERIF = '"Noto Serif SC", "Songti SC", serif';
export const SANS = '"Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", "Noto Color Emoji", sans-serif';
export const MONO = '"JetBrains Mono", ui-monospace, monospace';

export const useFonts = () => {
  const [handle] = useState(() => delayRender("Loading Yike Nail fonts"));
  useEffect(() => {
    const load = async () => {
      await Promise.all([
        document.fonts.load(`600 32px ${SERIF}`),
        document.fonts.load(`400 16px "Noto Sans SC"`),
        document.fonts.load(`700 16px "Plus Jakarta Sans"`),
        document.fonts.load(`500 12px ${MONO}`),
      ]);
      await document.fonts.ready;
      continueRender(handle);
    };
    load().catch((error) => cancelRender(error));
  }, [handle]);
};
