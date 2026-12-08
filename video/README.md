# Yike Nail guide video

Remotion 4 composition `YikeNailGuide`: 1920×1080, 60fps, 4500 frames (75s).

```bash
cd video
python3 scripts/stage_assets.py
python3 scripts/generate_audio.py
npm install
npx remotion still src/index.ts YikeNailGuide out/stills/frame.png --frame=150
npx remotion render src/index.ts YikeNailGuide out/yike-nail-guide.mp4 --codec=h264
```

`web/` is not part of this package. UI timing follows the v3 feed (single-image stack, ModeDock, Safari → Home Screen → standalone).
