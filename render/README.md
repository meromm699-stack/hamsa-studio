# Hamsa reel renderer

Renders a 1080x1920 MP4 from the `render_payload` that the `hamsa-studio`
n8n webhook returns (or from the whole webhook response).

- `render.py` — ffmpeg + libass. Each scene is an animated dark gradient, the
  on-screen Arabic text is burned with Noto Naskh Arabic (harakat and letter
  joining are correct), timings come from `start_at`/`end_at` (falling back to
  `seconds`), and a silent AAC track is added.
- `fonts/NotoNaskhArabic-Regular.ttf` — OFL, from the Noto project.
- Workflow: `.github/workflows/render-reel.yml` (workflow_dispatch with a
  `payload` input). The MP4 is committed to `renders/` on `main` and served by
  GitHub Pages at `https://meromm699-stack.github.io/hamsa-studio/renders/<name>.mp4`.

Local run:

```
python3 render/render.py --payload payload.json --out out.mp4 --fontsdir render/fonts
```
