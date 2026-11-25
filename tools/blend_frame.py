#!/usr/bin/env python3
"""Blend first/last scene anchors at ratio a (0=first, 1=last) -> one reference frame."""
import sys, json
from PIL import Image
spec = json.loads(sys.argv[1])
first = Image.open(spec['first']).convert('RGB')
last = Image.open(spec['last']).convert('RGB').resize(first.size, Image.LANCZOS)
Image.blend(first, last, float(spec.get('a', 0.0))).save(spec['out'])
print('OK')
