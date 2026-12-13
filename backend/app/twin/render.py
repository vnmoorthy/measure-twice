"""Async wrappers around headless Blender (rendering) and ffmpeg (encoding)."""
from __future__ import annotations

import asyncio
import json
import os
import shutil
from pathlib import Path

BLENDER = os.environ.get("BLENDER_BIN", "/Applications/Blender.app/Contents/MacOS/Blender")
SCRIPT = str(Path(__file__).with_name("blender_twin.py"))
_sem = asyncio.Semaphore(int(os.environ.get("BLENDER_CONCURRENCY", "3")))


def blender_available() -> bool:
    return Path(BLENDER).exists()


async def _run(cmd: list[str], timeout: float = 600) -> str:
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        raise RuntimeError(f"timeout: {' '.join(cmd[:3])}")
    text = out.decode(errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"{cmd[0]} failed ({proc.returncode}): {text[-1500:]}")
    return text


async def blender_job(job: dict, workdir: Path) -> str:
    workdir.mkdir(parents=True, exist_ok=True)
    jp = workdir / "job.json"
    jp.write_text(json.dumps(job))
    async with _sem:
        out = await _run([BLENDER, "--background", "--factory-startup", "--python", SCRIPT, "--", str(jp)])
    if "MT_DONE" not in out:
        raise RuntimeError("blender produced no output: " + out[-1500:])
    return out


async def render_first_frame(layout: dict, out_dir: Path, samples: int = 32, pusher_pose=None, along_x: bool = True) -> Path:
    job = {"mode": "frame", "layout": layout, "out_dir": str(out_dir), "frame_res": [1248, 704], "samples": samples, "along_x": along_x}
    if pusher_pose is not None:
        job["pusher_pose"] = list(pusher_pose)
    await blender_job(job, out_dir)
    return out_dir / "first_frame.png"


async def render_clip(layout: dict, poses: list, along_x: bool, out_dir: Path, fps: int = 12, res=(768, 432)) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    pp = out_dir / "poses.json"
    pp.write_text(json.dumps(poses))
    await blender_job({"mode": "clip", "layout": layout, "poses": str(pp), "along_x": along_x, "out_dir": str(out_dir),
                       "clip_res": list(res), "clip_fps": fps, "samples": 4}, out_dir)
    mp4 = out_dir / "referee.mp4"
    await encode(out_dir / "frames" / "%04d.jpg", fps, mp4)
    shutil.rmtree(out_dir / "frames", ignore_errors=True)
    pp.unlink(missing_ok=True)
    return mp4


async def encode(pattern: Path, fps: int, mp4: Path) -> None:
    await _run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(pattern),
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-crf", "22", str(mp4)])


async def sample_frames(mp4: Path, out_dir: Path, n: int = 6, width: int = 640) -> list[Path]:
    """Evenly sample n frames (always including first and last) for the vision judge."""
    out_dir.mkdir(parents=True, exist_ok=True)
    probe = await _run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                        "stream=nb_read_packets", "-of", "csv=p=0", str(mp4)])
    total = max(1, int(probe.strip().split()[0]))
    idxs = sorted({round(i * (total - 1) / (n - 1)) for i in range(n)})
    sel = "+".join(f"eq(n\\,{i})" for i in idxs)
    await _run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(mp4), "-vf", f"select='{sel}',scale={width}:-2",
                "-vsync", "0", str(out_dir / "f%02d.jpg")])
    return sorted(out_dir.glob("f*.jpg"))
