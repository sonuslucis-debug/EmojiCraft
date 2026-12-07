"""Check that the bundled emoji font covers every entry in the dataset.

Usage:
    python scripts/check-font-coverage.py [path-to-font.ttf]

Without an argument the script checks src/renderer/fonts/NotoColorEmoji.ttf.
Requires fontTools: pip install fonttools
"""
import json
import os
import sys
from collections import Counter

from fontTools.ttLib import TTFont

sys.stdout.reconfigure(encoding='utf-8')

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
font_path = (
    sys.argv[1]
    if len(sys.argv) > 1
    else os.path.join(root, 'src', 'renderer', 'fonts', 'NotoColorEmoji.ttf')
)

with open(os.path.join(root, 'src', 'renderer', 'data', 'emojis.js'), encoding='utf-8') as fh:
    text = fh.read()
payload = text.split('window.EMOJICRAFT_DATA = ', 1)[1].rsplit(';', 1)[0]
data = json.loads(payload)

font = TTFont(font_path, fontNumber=0)
cmap = font.getBestCmap()
print('Font:', font_path)
print('Glyph count:', len(cmap))
print('Version:', font['name'].getDebugName(5))

# Zero-width joiners, variation selectors and combining keycaps are supplied by
# the shaping engine rather than the font's cmap.
ignored = {0xFE0F, 0x200D, 0x20E3}
missing = []
for entry in data['emojis']:
    codes = [int(part, 16) for part in entry['hexcode'].split('-')]
    absent = [code for code in codes if code not in cmap and code not in ignored]
    if absent:
        missing.append((str(entry['version']), entry['hexcode'], entry['emoji'], entry['label'], absent))

print('Entries with missing codepoints:', len(missing), 'of', len(data['emojis']))
print('By version:', dict(Counter(item[0] for item in missing)))
for item in sorted(missing, key=lambda row: (row[0], row[1]))[:80]:
    print(f"  {item[0]:>4} {item[2]} {item[3]} [{item[1]}] missing={[hex(c) for c in item[4]]}")

sys.exit(1 if missing else 0)
