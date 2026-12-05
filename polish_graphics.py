#!/usr/bin/env python3
"""Validate the shared ATOMIX renderer; this script does not rewrite production files."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
PAGES = [
    ROOT / "index.html",
    ROOT / "web" / "index.html",
    ROOT / "desktop" / "renderer" / "index.html",
    ROOT / "android" / "app" / "src" / "main" / "assets" / "index.html",
]

def main() -> int:
    missing = [str(path.relative_to(ROOT)) for path in PAGES if not path.is_file()]
    if missing:
        print("Missing renderer copies: " + ", ".join(missing), file=sys.stderr)
        return 1
    pages = [path.read_text(encoding="utf-8") for path in PAGES]
    if any(page != pages[0] for page in pages[1:]):
        print("Shared HTML renderers have drifted.", file=sys.stderr)
        return 1
    source = pages[0]
    required = [
        "function representativeMoleculeCount(item)",
        "inkPointCount=0",
        "renderer.toneMappingExposure=.98",
        "const key=new THREE.DirectionalLight(0xdde9ff,.58)",
        "setSplitHeight(startH-dy)",
    ]
    missing_markers = [marker for marker in required if marker not in source]
    if missing_markers:
        print("Renderer validation failed: " + ", ".join(missing_markers), file=sys.stderr)
        return 1
    print("ATOMIX shared renderer validation passed (four identical platform copies).")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
