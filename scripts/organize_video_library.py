"""Preview or apply the lifecycle folder layout to an existing Spielbot library."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as gapp
from pipeline.video_library import STAGES


def organize(*, apply: bool, leave: set[str]) -> None:
    root = gapp.OUTPUT_DIR
    if apply:
        gapp._prepare_video_library()
    moves = []
    paired = set()
    for wd in sorted(root.iterdir()):
        if wd.name in STAGES or not gapp._is_library_job_path(wd):
            continue
        final = gapp._owned_library_final(wd)
        if final is not None:
            if final in paired:
                raise ValueError(f"Multiple projects refer to {final.name}. Review their records first.")
            paired.add(final)
        if wd.name in leave:
            print(f"Held: {wd.name}")
            continue
        meta = gapp._read_json(wd / "job.json") if (wd / "job.json").is_file() else {}
        if meta.get("status") == "running" and gapp._process_running(meta.get("pid")):
            print(f"Active render, try again later: {wd.name}")
            continue
        stage = gapp._library_job_category(wd)
        moves.append((wd, stage))
        print(f"{wd.name} -> {stage}/" + (f" (with {final.name})" if final else ""))
    for loose in sorted(set(root.glob("*.mp4")) - paired):
        print(f"Unmatched MP4, left in place: {loose.name}")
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
