"""Preview or apply the lifecycle folder layout to an existing Spielbot library."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as gapp
from pipeline import video_library


def organize(*, apply: bool, leave: set[str]) -> None:
    root = gapp.OUTPUT_DIR
    if apply:
        gapp._prepare_video_library()
    moves = []
    paired = set()
    cfg = gapp.load_config()
    for wd in sorted(video_library.iter_jobs(root)):
        if not gapp._is_library_job_path(wd):
            continue
        final = gapp._owned_library_final(wd)
        if final is not None:
            if final in paired:
                raise ValueError(f"Multiple projects refer to {final.name}. Review their records first.")
            paired.add(final)
        stage = video_library.stage_for(root, wd) or gapp._library_job_category(wd)
        dest = gapp._library_job_destination(wd, stage, cfg=cfg)
        if wd == dest:
            continue
        if wd.name in leave:
            print(f"Held: {wd.name}")
            continue
        meta = gapp._read_json(wd / "job.json") if (wd / "job.json").is_file() else {}
        if meta.get("status") == "running" and gapp._process_running(meta.get("pid")):
            print(f"Active render, try again later: {wd.name}")
            continue
        moves.append((wd, stage))
        print(f"{wd.relative_to(root)} -> {dest.parent.relative_to(root)}/"
              + (f" (with {final.name})" if final else ""))
    for parent in video_library.iter_job_parents(root):
        for loose in sorted(p for p in parent.glob("*.mp4") if p.is_file() and p not in paired):
            print(f"Unmatched MP4, left in place: {loose.relative_to(root)}")
    if apply:
        for wd, stage in moves:
            gapp._move_library_job(wd, stage)
    print(f"{len(moves)} projects {'moved' if apply else 'to move'}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="apply the previewed moves")
    parser.add_argument("--leave", action="append", default=[], metavar="NAME",
                        help="leave this project folder at its current path (repeatable)")
    args = parser.parse_args()
    organize(apply=args.apply, leave=set(args.leave))
