#!/usr/bin/env python3
"""Fetch a background image per scene from Pollinations (free, no key).

- prompt = scene.image_prompt (English, preferred) or scene.visual_prompt
- Hamsa style tokens appended, and explicit "no text, no letters, no watermark"
- output: 576x1024 JPEG from the service -> bottom 6% cropped -> lanczos upscale
  to 1080x1920, saved as <outdir>/scene01.jpg ...
- free tier allows 1 image / 45s per network, so we wait between calls
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

STYLE = (
    "muted emerald green and sand tones, deep green shadows, soft cinematic light, "
    "calm spiritual atmosphere, minimal, film grain, shallow depth of field, "
    "no people faces, no text, no letters, no words, no watermark, no logo, "
    "vertical 9:16 composition"
)


def build_prompt(scene):
    base = (scene.get("image_prompt") or scene.get("visual_prompt") or "").strip()
    return f"{base}, {STYLE}" if base else STYLE


def fetch(url, dest, tries=3):
    for attempt in range(1, tries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "hamsa-render"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if len(data) < 2000 or data[:2] != b"\xff\xd8":
                raise RuntimeError(f"not a jpeg ({len(data)} bytes)")
            with open(dest, "wb") as fh:
                fh.write(data)
            return True
        except Exception as exc:  # noqa: BLE001
            msg = str(exc)
            print(f"  attempt {attempt} failed: {msg}", flush=True)
            if "402" in msg or "FREE_LIMIT" in msg:
                time.sleep(50)
            else:
                time.sleep(10)
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--payload", required=True)
    ap.add_argument("--outdir", required=True)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--gap", type=int, default=46, help="seconds between requests (free tier)")
    ap.add_argument("--model", default="flux")
    args = ap.parse_args()

    raw = json.load(open(args.payload, encoding="utf-8"))
    p = raw.get("render_payload") or raw
    scenes = p.get("scenes") or []
    os.makedirs(args.outdir, exist_ok=True)
    W = int(p.get("width") or 1080)
    H = int(p.get("height") or 1920)

    for i, scene in enumerate(scenes, 1):
        prompt = build_prompt(scene)
        url = (
            "https://image.pollinations.ai/prompt/"
            + urllib.parse.quote(prompt)
            + f"?width=1080&height=1920&nologo=true&seed={args.seed + i}&model={args.model}"
        )
        raw_path = os.path.join(args.outdir, f"raw{i:02d}.jpg")
        final_path = os.path.join(args.outdir, f"scene{i:02d}.jpg")
        if os.path.exists(final_path):
            print(f"scene{i:02d}: already there", flush=True)
            continue
        print(f"scene{i:02d}: {prompt[:110]}...", flush=True)
        if not fetch(url, raw_path):
            print(f"scene{i:02d}: FAILED", flush=True)
            continue
        # crop the bottom 6% (watermark) and upscale to the reel size
        vf = (
            f"crop=iw:ih*0.94:0:0,"
            f"scale={W}:{H}:flags=lanczos,"
            f"eq=brightness=-0.04:saturation=0.95"
        )
        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", raw_path,
             "-vf", vf, "-q:v", "2", final_path],
            check=True,
        )
        print(f"scene{i:02d}: ok ({os.path.getsize(final_path)} bytes)", flush=True)
        if i < len(scenes):
            time.sleep(args.gap)


if __name__ == "__main__":
    main()
