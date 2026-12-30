"""Turns a VideoWay job (sent from استديو همسة) into VideoWay's reels.json.

    python3 -I videoway/build_job.py job.json /path/to/videoway-checkout

The VideoWay code itself is not stored in this repo: the workflow clones the
public project at a fixed commit for each run (private, personal use).
"""
import json
import pathlib
import re
import sys
import urllib.request

MAX_BYTES = 40 * 1024 * 1024
TEMPLATES = {"classic", "editorial", "split", "kinetic", "showcase",
             "before-after", "behind-subject", "flat-center", "photo-pill",
             "sentence-mark", "shape-subject", "split-text-photo", "stat-number"}
COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


def fetch(url, dest):
    if not isinstance(url, str) or not url.startswith("https://"):
        return None
    req = urllib.request.Request(url, headers={"User-Agent": "hamsa-videoway"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise SystemExit(f"file too big: {url}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return dest


def clean_id(s, n):
    s = re.sub(r"[^A-Za-z0-9-]", "-", str(s or f"reel{n}")).strip("-").lower()
    return (s or f"reel{n}")[:40]


def main():
    job = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
    vw = pathlib.Path(sys.argv[2])
    media = vw / "media"
    reels = []
    for n, r in enumerate(job.get("reels") or [], 1):
        rid = clean_id(r.get("id"), n)
        dur = float(r.get("duration") or 12)
        dur = max(5.0, min(dur, 90.0))
        hooks = [str(h)[:160] for h in (r.get("hooks") or []) if str(h).strip()][:5] or [""]
        cta = str(r.get("cta") or "")[:120]
        cta_s = 2.5 if cta else 0
        beats = []
        if r.get("beats"):
            for b in r["beats"][:12]:
                beats.append({"t": float(b["t"]), "text": str(b["text"])[:200]})
        else:
            lines = [str(x)[:200] for x in (r.get("lines") or []) if str(x).strip()][:12]
            if lines:
                hook_len = min(3.0, dur / (len(lines) + 2))
                step = (dur - cta_s - hook_len) / len(lines)
                beats = [{"t": round(hook_len + i * step, 2), "text": t} for i, t in enumerate(lines)]
        out = {"id": rid, "hooks": hooks, "beats": beats, "cta": cta, "duration": dur}
        tpl = r.get("template")
        if tpl in TEMPLATES:
            out["template"] = tpl
        for k in ("accent", "ground", "ink"):
            if COLOR.match(str(r.get(k) or "")):
                out[k] = r[k]
        for k in ("kicker", "ghost"):
            if r.get(k):
                out[k] = str(r[k])[:60]
        if r.get("image"):
            p = fetch(r["image"], media / f"{rid}-bg.jpg")
            if p:
                out["image"] = str(p.relative_to(vw))
        pair = []
        for i, u in enumerate((r.get("images") or [])[:2]):
            p = fetch(u, media / f"{rid}-card{i}.jpg")
            if p:
                pair.append(str(p.relative_to(vw)))
        if pair:
            out["images"] = pair
        for k, gain in (("vo", "vo_gain"), ("beat", "beat_gain")):
            if r.get(k):
                p = fetch(r[k], media / f"{rid}-{k}.audio")
                if p:
                    out[k] = str(p.relative_to(vw))
                    if r.get(gain) is not None:
                        out[gain] = max(0.0, min(float(r[gain]), 2.0))
        reels.append(out)
    if not reels:
        raise SystemExit("no reels in job")
    cfg = {"out": "_out", "fps": 30,
           "defaults": {"ground": "#1F1E1D", "ink": "#FAF7EF", "accent": "#C9A24B", "cta_seconds": 2.5},
           "reels": reels}
    (vw / "reels.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps([{"id": r["id"], "hooks": len(r["hooks"]), "beats": len(r["beats"]),
                       "template": r.get("template", "classic")} for r in reels], ensure_ascii=False))


if __name__ == "__main__":
    main()
