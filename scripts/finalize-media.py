#!/usr/bin/env python3
"""Validate captured PNGs and install them at the manifest's public paths."""
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / 'dist/media'
manifest = json.loads((MEDIA / 'manifest.json').read_text())
for item in manifest['assets']:
    source = MEDIA / (item['name'] + '.png')
    with Image.open(source) as screenshot:
        if screenshot.width != item['width']:
            raise ValueError(f'{source}: unexpected width {screenshot.width}')
        # Promotional compositions have fixed store/OG dimensions. Native app
        # screenshots retain their complete rendered document height.
        if item['name'].startswith(('0', 'baku-')) and screenshot.height != item['height']:
            raise ValueError(f'{source}: unexpected height {screenshot.height}')
        rgb = screenshot.convert('RGB')
        item['renderedSize'] = list(rgb.size)
        for target in item['destinations']:
            destination = ROOT / target
            destination.parent.mkdir(parents=True, exist_ok=True)
            rgb.save(destination, optimize=True)
        item['sha256'] = hashlib.sha256((ROOT / item['destinations'][0]).read_bytes()).hexdigest()

manifest['renderer'] = 'T3 html_preview, dark appearance; shipping extension HTML/CSS/JS in isolated frames'
(ROOT / 'docs/assets/media-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(f"Installed {len(manifest['assets'])} code-rendered assets (RGB PNG).")
