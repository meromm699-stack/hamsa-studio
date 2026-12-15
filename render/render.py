#!/usr/bin/env python3
"""Render a Hamsa reel (1080x1920 MP4) from an n8n render_payload.

ffmpeg + libass only. Each scene becomes an animated dark gradient, the Arabic
on-screen text is burned with libass (correct harakat and letter joining) using
Noto Naskh Arabic, timings come from scene start_at/end_at when present,
otherwise from seconds. Silent AAC track is added so players behave.
"""
import argparse
import json
import os
import subprocess
import sys

PALETTES = [
    ("0x0B1220", "0x1B3A4B"),
    ("0x101B2E", "0x243B55"),
    ("0x0E1B1E", "0x1F3D3A"),
    ("0x141026", "0x2A2447"),
    ("0x1A1113", "0x3A2530"),
    ("0x07131C", "0x123A4A"),
]


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write("CMD: " + " ".join(cmd) + "\n")
        sys.stderr.write(r.stderr[-4000:] + "\n")
        raise SystemExit(1)
    return r


def wrap_text(text, max_chars):
    words = str(text).split()
    lines, cur = [], ""
    for w in words:
        cand = (cur + " " + w).strip()
        if visible_len(cand) <= max_chars or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


MARKS = "\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0653\u0654\u0655\u0670\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06dd\u06de\u06df\u06e0\u06e1\u06e2\u06e3\u06e4\u06e5\u06e6\u06e7\u06e8\u06e9\u06ea\u06eb\u06ec\u06ed"


def visible_len(text):
    return len("".join(ch for ch in str(text) if ch not in MARKS))


def pick_fontsize(text):
    n = visible_len(text)
    if n <= 18:
        return 96
    if n <= 28:
        return 84
    if n <= 40:
        return 72
    return 62


def ass_time(t):
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def ass_escape(text):
    return (
        str(text)
        .replace("\\", "/")
        .replace("{", "(")
        .replace("}", ")")
        .replace("\n", " ")
        .strip()
    )


def scene_timings(scenes):
    if all(s.get("start_at") is not None and s.get("end_at") is not None for s in scenes):
        return [(float(s["start_at"]), float(s["end_at"])) for s in scenes]
    out, cursor = [], 0.0
    for s in scenes:
        d = float(s.get("seconds") or 0) or 1.0
        out.append((cursor, cursor + d))
        cursor += d
    return out


def build_ass(scenes, times, handle, font_name, path):
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Hamsa,{font_name},96,&H00FFFFFF,&H00FFFFFF,&H00202020,&H90000000,0,0,0,0,100,100,0,0,1,4,3,5,90,90,90,1
Style: Handle,DejaVu Sans,36,&H99FFFFFF,&H99FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3,0,2,60,60,120,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    for scene, (start, end) in zip(scenes, times):
        text = ass_escape(scene.get("on_screen_text") or "")
        if not text:
            continue
        fs = pick_fontsize(text)
        wrapped = wrap_text(text, 20 if fs >= 84 else 26)
        body = "\\N".join(wrapped)
        lines.append(
            f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Hamsa,,0,0,0,,"
            f"{{\\fs{fs}}}{body}\n"
        )
    if handle:
        total = times[-1][1] if times else 1
        lines.append(
            f"Dialogue: 0,{ass_time(0)},{ass_time(total)},Handle,,0,0,0,,{ass_escape(handle)}\n"
        )
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("".join(lines))
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--payload", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--fontsdir", default="fonts")
    ap.add_argument("--font-name", default="Noto Naskh Arabic")
    ap.add_argument("--handle", default=None)
    ap.add_argument("--workdir", default=None)
    args = ap.parse_args()

    raw = json.load(open(args.payload, encoding="utf-8"))
    p = raw.get("render_payload") or raw
    scenes = p.get("scenes") or []
    if not scenes:
        raise SystemExit("payload has no scenes")

    W = int(p.get("width") or 1080)
    H = int(p.get("height") or 1920)
    FPS = int(p.get("fps") or 30)
    handle = args.handle if args.handle is not None else (p.get("handle") or "")

    times = scene_timings(scenes)
    total = round(times[-1][1], 2)

    workdir = args.workdir or os.path.join(os.path.dirname(os.path.abspath(args.out)), "_work")
    os.makedirs(workdir, exist_ok=True)
    ass_path = os.path.join(workdir, "reel.ass")
    build_ass(scenes, times, handle, args.font_name, ass_path)

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for i, (start, end) in enumerate(times):
        dur = max(round(end - start, 2), 0.5)
        c0, c1 = PALETTES[i % len(PALETTES)]
        cmd += ["-f", "lavfi", "-i",
                f"gradients=s={W}x{H}:c0={c0}:c1={c1}:speed=0.015:d={dur}:r={FPS}"]
    n = len(times)
    cmd += ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
    concat_inputs = "".join(f"[{i}:v]" for i in range(n))
    fc = (
        f"{concat_inputs}concat=n={n}:v=1:a=0[bg];"
        f"[bg]ass={ass_path}:fontsdir={args.fontsdir}[txt];"
        f"[txt]fade=t=in:st=0:d=0.4,fade=t=out:st={max(total-0.6,0)}:d=0.6[v]"
    )
    cmd += ["-filter_complex", fc, "-map", "[v]", "-map", f"{n}:a",
            "-t", str(total), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-pix_fmt", "yuv420p", "-r", str(FPS),
            "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", args.out]
    run(cmd)

    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", args.out],
        capture_output=True, text=True,
    )
    info = json.loads(probe.stdout or "{}")
    fmt = info.get("format", {})
    vs = [s for s in info.get("streams", []) if s.get("codec_type") == "video"]
    print(json.dumps({
        "out": args.out,
        "duration_s": round(float(fmt.get("duration", 0)), 2),
        "size_bytes": int(fmt.get("size", 0)),
        "width": vs[0].get("width") if vs else None,
        "height": vs[0].get("height") if vs else None,
        "fps": vs[0].get("r_frame_rate") if vs else None,
        "scenes": len(scenes),
        "total_seconds": p.get("total_seconds"),
        "captions": len(p.get("captions") or []),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
