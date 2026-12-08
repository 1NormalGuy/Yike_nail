import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AudioTrack } from "./components/AudioTrack";
import { JiangYike, LuYijie, TravelBouquet } from "./components/Characters";
import { PhoneMockup } from "./components/PhoneMockup";
import { AddConfirm, HomeScreen, SafariChrome } from "./components/SafariInstallFlow";
import { Callout, Dialogue, EndCard, HeartDrift, StageBackdrop } from "./components/StageShell";
import { DetailView, FeedView, GalleryView } from "./components/YikeNailViews";
import type { Scene } from "./scene";
import { sceneAt } from "./scene";
import { SANS, useFonts } from "./theme";

function PhoneBody({ scene }: { scene: Scene }) {
  const screen = scene.screen;
  if (screen.kind === "confirm") return <AddConfirm enter={screen.enter} />;
  if (screen.kind === "home") return <HomeScreen home={screen.home} feed={screen.feed} />;
  if (screen.kind === "gallery") return <GalleryView gallery={screen.gallery} />;
  if (screen.kind === "detail") return <DetailView detail={screen.detail} />;
  if (screen.safari) return <SafariChrome feed={screen.feed} sheet={screen.safari.sheet} />;
  return <FeedView feed={screen.feed} />;
}

export function YikeNailGuide() {
  useFonts();
  const frame = useCurrentFrame();
  const scene = sceneAt(frame);
  return (
    <AbsoluteFill style={{ background: "#14100F", fontFamily: SANS, overflow: "hidden" }}>
      <StageBackdrop scene={scene} />
      {scene.lu.op > 0.02 && (
        <div style={{ position: "absolute", left: scene.lu.x - 160, top: scene.lu.y - 520, opacity: scene.lu.op }}>
          <LuYijie mood={scene.lu.mood} />
        </div>
      )}
      {scene.jiang.op > 0.02 && (
        <div style={{ position: "absolute", left: scene.jiang.x - 170, top: scene.jiang.y - 520, opacity: scene.jiang.op }}>
          <JiangYike mood={scene.jiang.mood} />
        </div>
      )}
      {scene.phone.op > 0.01 && scene.end < 0.85 && (
        <PhoneMockup scene={scene}>
          <PhoneBody scene={scene} />
        </PhoneMockup>
      )}
      {scene.bouquet > 0.02 && scene.end < 0.35 && <TravelBouquet progress={scene.bouquet} />}
      <HeartDrift amount={scene.hearts} />
      <Dialogue scene={scene} />
      <Callout scene={scene} />
      {scene.end > 0.01 && <EndCard progress={scene.end} />}
      <AudioTrack />
    </AbsoluteFill>
  );
}
