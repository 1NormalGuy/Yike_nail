import { Composition } from "remotion";
import { DURATION, FPS } from "./timeline";
import { YikeNailGuide } from "./Video";

export function RemotionRoot() {
  return (
    <Composition
      id="YikeNailGuide"
      component={YikeNailGuide}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
}
