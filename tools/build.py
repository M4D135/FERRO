#!/usr/bin/env python3
"""Build the locked FERRO runtime and offline editor without any game checkout."""
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, str(ROOT / 'tools/build-render-shared.py'), '--check'], cwd=ROOT, check=True)
subprocess.run([sys.executable, str(ROOT / 'tools/build-world.py'), '--check'], cwd=ROOT, check=True)
for name in ['build-physx-runtime.py', 'check-ferro-lock.py', 'build-ferro-runtime.py', 'build-ferro-editor.py']:
    subprocess.run([sys.executable, str(ROOT / 'tools' / name)], cwd=ROOT, check=True)
