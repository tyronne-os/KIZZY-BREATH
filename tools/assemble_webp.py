#!/usr/bin/env python3
"""Assemble a sequence of PNG frames into an animated WebP clip."""
import sys, json
from PIL import Image, ImageSequence

def main():
    spec = json.loads(sys.argv[1])
    frames = spec['frames']
    out = spec['out']
    fps = spec.get('fps', 8)
    imgs = [Image.open(f).convert('RGB') for f in frames]
    # Optional subtle Ken Burns zoom/pan per frame for motion feel
    motion = spec.get('motion', True)
    if motion and len(imgs) > 1:
        processed = []
        for i, im in enumerate(imgs):
            w, h = im.size
            # slowly zoom 1.0 -> 1.06 across frames, offset slightly
            scale = 1.0 + 0.06 * (i / max(1, len(imgs)-1))
            nw, nh = int(w*scale), int(h*scale)
            z = im.resize((nw, nh), Image.LANCZOS)
            left = (nw - w)//2 + int((i/max(1,len(imgs)-1))*8)
            top = (nh - h)//2
            left = max(0, min(left, nw-w)); top = max(0, min(top, nh-h))
            processed.append(z.crop((left, top, left+w, top+h)))
        imgs = processed
    imgs[0].save(out, save_all=True, append_images=imgs[1:], duration=int(1000/fps), loop=0, quality=80, method=4)
    print('OK', out, len(imgs))

if __name__ == '__main__':
    main()
