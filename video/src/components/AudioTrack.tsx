import { Audio, Sequence, staticFile } from "remotion";
import { FOLEY, bgmVolume } from "../timeline";

export function AudioTrack() {
  return (
    <>
      <Audio src={staticFile("audio/bgm.wav")} volume={(frame) => bgmVolume(frame)} />
      {FOLEY.map((cue) => (
        <Sequence key={`${cue.file}-${cue.frame}`} from={cue.frame} durationInFrames={cue.dur ?? 80}>
          <Audio src={staticFile(`audio/${cue.file}`)} volume={cue.volume ?? 1} />
        </Sequence>
      ))}
    </>
  );
}
