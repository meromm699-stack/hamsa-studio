#!/usr/bin/env python3
"""Render a Hamsa reel (1080x1920 MP4) from an n8n render_payload.

ffmpeg + libass only.
- background: Hamsa palette gradient (emerald / sand / clay family) + a very
  subtle Islamic star lattice + fine grain
- text: burned with libass (correct Arabic joining and harakat) in Noto Naskh
  Arabic, sized so the longest line fills ~78% of the frame width, max 3 lines,
  vertically centred, with a 0.4s fade+scale-in and a 0.3s fade-out
- timings from scene start_at/end_at (fallback: seconds)
- silent AAC track
"""
import argparse
import json
import os
import re
import subprocess
import sys

# Hamsa palette: emerald / sand / clay, all dark enough for white text
PALETTES = [
    ("0x0A241E", "0x11402F"),  # emerald deep
    ("0x10322A", "0x17483A"),  # emerald mid
    ("0x0D2C26", "0x134639"),  # teal emerald
    ("0x1B2620", "0x28382E"),  # sage
    ("0x262014", "0x342D1F"),  # sand dark
    ("0x2C1F18", "0x3C2A21"),  # clay dark
]

MARKS = "\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0653\u0654\u0655\u0670\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06dd\u06de\u06df\u06e0\u06e1\u06e2\u06e3\u06e4\u06e5\u06e6\u06e7\u06e8\u06e9\u06ea\u06eb\u06ec\u06ed"


def visible_len(text):
    return len("".join(ch for ch in str(text) if ch not in MARKS))


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write("CMD: " + " ".join(cmd) + "\n")
        sys.stderr.write(r.stderr[-4000:] + "\n")
        raise SystemExit(1)
    return r


def download_audio(url, workdir):
    """Fetch the reel's voice track (e.g. a library mp3) into workdir."""
    import urllib.request
    dst = os.path.join(workdir, "voice" + (os.path.splitext(url.split("?")[0])[1] or ".mp3"))
    req = urllib.request.Request(url, headers={"User-Agent": "hamsa-render/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dst, "wb") as fh:
        fh.write(r.read())
    return dst


def measure_width(text, fontsdir, font_name, tmpdir, fs=100):
    """Render the line through libass at fs=100 on a wide canvas and measure it."""
    safe = ass_escape(text).replace("\\", "/")
    probe = os.path.join(tmpdir, "probe.ass")
    png = os.path.join(tmpdir, "probe.png")
    with open(probe, "w", encoding="utf-8") as fh:
        fh.write(f"""[Script Info]
ScriptType: v4.00+
PlayResX: 3000
PlayResY: 400
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Probe,{font_name},{fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:01.00,Probe,,0,0,0,,{safe}
""")
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
         "-i", "color=c=black:s=3000x400:d=1", "-frames:v", "1",
         "-vf", f"ass={probe}:fontsdir={fontsdir}", png],
        capture_output=True, text=True,
    )
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", png, "-vf", "bbox", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    found = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
    return int(found[-1][0]) if found else None


def split_lines(text, n):
    words = str(text).split()
    if n <= 1 or len(words) <= 1:
        return [str(text)]
    total = sum(visible_len(w) for w in words) + len(words) - 1
    target = total / n
    lines, cur = [], ""
    for i, w in enumerate(words):
        cand = (cur + " " + w).strip()
        remaining_words = len(words) - i
        remaining_lines = n - len(lines) - 1
        if cur and visible_len(cand) > target and remaining_lines > 0 and remaining_words >= remaining_lines:
            lines.append(cur)
            cur = w
        else:
            cur = cand
    if cur:
        lines.append(cur)
    return lines


def ass_time(t):
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def ass_escape(text):
    return str(text).replace("\\", "/").replace("{", "(").replace("}", ")").replace("\n", " ").strip()


def normalize(text):
    t = "".join(ch for ch in str(text) if ch not in MARKS)
    for ch in "؟?،,.:;!«»\"'()[]-–—":
        t = t.replace(ch, " ")
    return " ".join(t.split())


def scene_timings(scenes):
    if all(s.get("start_at") is not None and s.get("end_at") is not None for s in scenes):
        return [(float(s["start_at"]), float(s["end_at"])) for s in scenes]
    out, cursor = [], 0.0
    for s in scenes:
        d = float(s.get("seconds") or 0) or 1.0
        out.append((cursor, cursor + d))
        cursor += d
    return out


def build_ass(scenes, times, handle, font_name, path, fontfile, tmpdir, W, H, hook="", xfade=0.0):
    if xfade:
        times = [(max(0.0, a - xfade * i), b - xfade * i) for i, (a, b) in enumerate(times)]
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Hamsa,{font_name},110,&H00FFFFFF,&H00FFFFFF,&H00101412,&H90000000,0,0,0,0,100,100,0,0,1,5,4,5,60,60,60,1
Style: Handle,DejaVu Sans,30,&H80FFFFFF,&H80FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,60,60,100,1
Style: Hook,{font_name},44,&H005CB4E2,&H005CB4E2,&H00140C06,&H90000000,0,0,0,0,100,100,0,0,1,4,3,8,90,90,288,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    target_w = 0.78 * W
    cache = {}
    out = [header]
    main_sizes = []
    hook_norm = normalize(hook)
    for i, (scene, (start, end)) in enumerate(zip(scenes, times)):
        raw = ass_escape(scene.get("on_screen_text") or "")
        if not raw:
            continue
        scene_norm = normalize(raw)
        if hook_norm and len(scene_norm) >= 8 and (scene_norm in hook_norm or hook_norm in scene_norm):
            continue
        if (i + 1) % 3 == 0:            # كل مشهد تالت: صورة بدون كلام
            continue
        text = raw
        if visible_len(text) > 30:
            lines = split_lines(text, 2)
        else:
            lines = [text]
        body = "\\N".join(lines)
        fs = 74 if len(lines) == 1 else 62
        show_end = min(start + 3.2, end - 0.2)
        tag = (
            f"{{\\an2\\pos({W // 2},{int(H * 0.80)})\\fs{fs}\\bord5\\shad2"
            f"\\fad(350,450)}}"
        )
        main_sizes.append(fs)
        out.append(f"Dialogue: 0,{ass_time(start + 0.15)},{ass_time(show_end)},Hamsa,,0,0,0,,{tag}{body}\n")
    if hook:
        total = times[-1][1] if times else 1
        hook_txt = ass_escape(hook)
        base = sorted(main_sizes)[len(main_sizes) // 2] if main_sizes else 110
        target = max(34, min(int(0.9 * base), 96))
        chosen, chosen_fs = [hook_txt], None
        for n in (1, 2):
            lines = split_lines(hook_txt, n) if n > 1 else [hook_txt]
            widest = max(measure_width(l, os.path.dirname(fontfile) or ".", font_name, tmpdir) or 1 for l in lines)
            fs_fit = int((0.76 * W) * 100 / widest)
            fs_fit = min(fs_fit, int((0.16 * H) / (1.45 * len(lines))))
            if fs_fit >= target:
                chosen, chosen_fs = lines, target
                break
            chosen, chosen_fs = lines, fs_fit
        hfs = max(34, chosen_fs or target)
        hook_txt = "\\N".join(chosen)
        out.append(
            f"Dialogue: 0,{ass_time(0)},{ass_time(min(3.2, total))},Hook,,0,0,0,,"
            f"{{\\an8\\pos({W // 2},{int(H * 0.10)})\\fs{hfs}\\fad(400,400)}}{hook_txt}\n"
        )
    if handle:
        total = times[-1][1] if times else 1
        out.append(f"Dialogue: 0,{ass_time(0)},{ass_time(total)},Handle,,0,0,0,,{ass_escape(handle)}\n")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("".join(out))
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--payload", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--fontsdir", default="fonts")
    ap.add_argument("--fontfile", default=None, help="TTF used to measure text width")
    ap.add_argument("--font-name", default="Noto Naskh Arabic")
    ap.add_argument("--pattern", default=None)
    ap.add_argument("--images-dir", default=None, help="sceneNN.jpg backgrounds (Ken Burns)")
    ap.add_argument("--handle", default=None)
    ap.add_argument("--hook", default=None)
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
    hook = args.hook if args.hook is not None else (p.get("hook") or "")

    fontfile = args.fontfile or os.path.join(args.fontsdir, "NotoNaskhArabic-Regular.ttf")
    if not os.path.exists(fontfile):
        raise SystemExit(f"font not found: {fontfile}")

    times = scene_timings(scenes)
    total = round(times[-1][1], 2)

    workdir = args.workdir or os.path.join(os.path.dirname(os.path.abspath(args.out)), "_work")
    os.makedirs(workdir, exist_ok=True)
    ass_path = os.path.join(workdir, "reel.ass")
    build_ass(scenes, times, handle, args.font_name, ass_path, fontfile, workdir, W, H, hook, xfade=0.3)

    pattern = args.pattern
    if pattern is None:
        cand = os.path.join(os.path.dirname(fontfile), "..", "pattern.png")
        pattern = cand if os.path.exists(cand) else None

    n = len(times)
    imgs = []
    if args.images_dir:
        for i in range(1, n + 1):
            cand = os.path.join(args.images_dir, f"scene{i:02d}.jpg")
            imgs.append(cand if os.path.exists(cand) else None)

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    seg_filters = []
    for i, (start, end) in enumerate(times):
        dur = max(round(end - start, 2), 0.5)
        img = imgs[i] if imgs else None
        if img:
            cmd += ["-loop", "1", "-t", str(dur), "-i", img]
            frames = int(round(dur * FPS))
            seg_filters.append(
                f"[{i}:v]scale={W * 2}:{H * 2}:flags=lanczos,"
                f"zoompan=z='min(1+{0.16 / max(frames, 1):.6f}*on,1.16)'"
                f":d={frames}:x='iw/2-(iw/zoom/2)+sin(on/60)*8':y='ih/2-(ih/zoom/2)-on*0.3':s={W}x{H}:fps={FPS},"
                f"setsar=1,eq=brightness=-0.06[seg{i}]"
            )
        else:
            c0, c1 = PALETTES[i % len(PALETTES)]
            cmd += ["-f", "lavfi", "-i",
                    f"gradients=s={W}x{H}:c0={c0}:c1={c1}:speed=0.008:d={dur}:r={FPS}"]
            seg_filters.append(f"[{i}:v]setsar=1[seg{i}]")

    idx = n
    if pattern and os.path.exists(pattern):
        cmd += ["-loop", "1", "-framerate", str(FPS), "-t", str(total), "-i", pattern]
        pat_idx = idx
        idx += 1
    else:
        pat_idx = None
    audio_idx = idx
    audio_path = None
    if p.get("audio_url"):
        try:
            audio_path = download_audio(str(p["audio_url"]), workdir)
        except Exception as exc:  # noqa: BLE001 - fall back to silence
            sys.stderr.write("audio download failed: %s\n" % exc)
            audio_path = None
    if audio_path:
        a_start = float(p.get("audio_start") or 0)
        cmd += ["-ss", "%.2f" % a_start, "-i", audio_path]
        if p.get("audio_end"):
            cmd += ["-t", "%.2f" % (float(p["audio_end"]) - a_start)]
    else:
        cmd += ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]

    XF = 0.3
    fc = ";".join(seg_filters) + ";"
    if n > 1:
        prev = "[seg0]"
        acc = times[0][1] - times[0][0]
        for i in range(1, n):
            out = f"[x{i}]"
            offset = max(acc - XF, 0)
            fc += f"{prev}[seg{i}]xfade=transition=fade:duration={XF}:offset={offset:.2f}{out};"
            prev = out
            acc = acc + (times[i][1] - times[i][0]) - XF
        fc += f"{prev}null[bg];"
    else:
        fc += "[seg0]null[bg];"

    last = "[bg]"
    if pat_idx is not None and not imgs:
        fc += f"[bg][{pat_idx}:v]overlay=shortest=1[ov];"
        last = "[ov]"
    fc += f"{last}noise=alls=3:allf=t+u[gr];"
    fc += f"[gr]ass={ass_path}:fontsdir={args.fontsdir}[txt];"
    total_out = round(sum(e - s0 for s0, e in times) - XF * max(n - 1, 0), 2)
    fc += f"[txt]fade=t=in:st=0:d=0.4,fade=t=out:st={max(total_out - 0.6, 0)}:d=0.6[v]"

    if audio_path:
        f_in = float(p.get("audio_fade_in", 0.5))
        f_out = float(p.get("audio_fade_out", 0.0))
        af = f"aresample=44100,apad,afade=t=in:st=0:d={f_in:.2f}"
        if f_out > 0:
            af += f",afade=t=out:st={max(total_out - f_out, 0):.2f}:d={f_out:.2f}"
        fc += f";[{audio_idx}:a]{af}[a]"
    else:
        fc += f";[{audio_idx}:a]anull[a]"
    cmd += ["-filter_complex", fc, "-map", "[v]", "-map", "[a]",
            "-t", str(total_out), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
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
        "pattern": bool(pat_idx is not None),
        "audio": "voice" if audio_path else "silent",
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
