#!/usr/bin/env python3
"""Build a clean, store-ready TabTidy extension ZIP archive excluding docs, tests, and dev tooling."""

import json
import os
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent
RUNTIME_FILES = [
    "manifest.json",
    "background.js",
    "classifier.js",
    "deep-classify.js",
    "storage.js",
    "tokens.css",
    "popup.html",
    "popup.css",
    "popup.js",
    "options.html",
    "options.css",
    "options.js",
    "icons/icon16.png",
    "icons/icon48.png",
    "icons/icon128.png",
]


def main() -> int:
    manifest_path = ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    version = manifest["version"]

    missing = [rel for rel in RUNTIME_FILES if not (ROOT / rel).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing required extension runtime files: {missing}")

    dist_dir = ROOT / "dist"
    dist_dir.mkdir(exist_ok=True)
    out_zip = dist_dir / f"TabTidy-v{version}.zip"

    # Deterministic timestamps so CI/local builds are reproducible.
    fixed_time = (2026, 1, 1, 0, 0, 0)
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in RUNTIME_FILES:
            src = ROOT / rel
            info = zipfile.ZipInfo(rel, date_time=fixed_time)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o644 & 0xFFFF) << 16
            zf.writestr(info, src.read_bytes())

    size_kb = out_zip.stat().st_size / 1024
    print(f"Built {os.path.relpath(out_zip, ROOT)} ({len(RUNTIME_FILES)} files, {size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
