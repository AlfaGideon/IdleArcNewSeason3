#!/usr/bin/env python3
"""Попиксельный разбор эталонного скриншота (без PIL): палитра, полосы, сетка карточек."""
import struct
import zlib
from collections import Counter
from pathlib import Path

PNG = Path(__file__).resolve().parents[2] / 'tmp-ref' / 'runes-183517.png'


def decode(path):
    data = path.read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    pos, idat, meta = 8, b'', None
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, depth, ctype = struct.unpack('>IIBB', chunk[:10])
            meta = (w, h, depth, ctype)
        elif typ == b'IDAT':
            idat += chunk
        elif typ == b'IEND':
            break
        pos += 12 + ln
    w, h, depth, ctype = meta
    assert depth == 8 and ctype in (2, 6), f'unsupported {depth} {ctype}'
    ch = 3 if ctype == 2 else 4
    raw = zlib.decompress(idat)
    stride = w * ch
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]; p += 1
        line = bytearray(raw[p:p + stride]); p += stride
        if f == 1:
            for i in range(ch, stride):
                line[i] = (line[i] + line[i - ch]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                b = prev[i]
                c = prev[i - ch] if i >= ch else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, ch, out


def px(img, w, ch, x, y):
    i = (y * w + x) * ch
    return img[i], img[i + 1], img[i + 2]


def main():
    w, h, ch, img = decode(PNG)
    print(f'size: {w}x{h} ch={ch}')

    # палитра (квантование кратно8)
    cnt = Counter()
    for y in range(0, h, 4):
        row = y * w * ch
        for x in range(0, w, 4):
            i = row + x * ch
            cnt[(img[i] >> 3 << 3, img[i + 1] >> 3 << 3, img[i + 2] >> 3 << 3)] += 1
    print('\nTOP-25 палитра:')
    for c, n in cnt.most_common(25):
        print(f'  #{c[0]:02x}{c[1]:02x}{c[2]:02x}  {n}')

    # профиль яркости по строкам → границы полос
    print('\nСтроки со сменой средней яркости (Δ>12):')
    prev_avg, marks = None, []
    for y in range(h):
        s = 0
        for x in range(0, w, 12):
            r, g, b = px(img, w, ch, x, y)
            s += (r * 299 + g * 587 + b * 114) // 1000
        avg = s / len(range(0, w, 12))
        if prev_avg is not None and abs(avg - prev_avg) > 12:
            marks.append((y, round(avg, 1)))
        prev_avg = avg
    # сгущаем метки
    merged = []
    for y, a in marks:
        if not merged or y - merged[-1][0] > 6:
            merged.append((y, a))
    for y, a in merged[:60]:
        print(f'  y={y}  avg_lum→{a}')

    # насыщенные прямоугольники (карточки рун) в средней зоне
    print('\nНасыщенные блоки (насыщенность>50, яркость>40):')

    def sat(r, g, b):
        mx, mn = max(r, g, b), min(r, g, b)
        return mx - mn

    runs = []
    for y in range(int(h * 0.25), int(h * 0.75), 4):
        x = 0
        while x < w:
            r, g, b = px(img, w, ch, x, y)
            if sat(r, g, b) > 50 and max(r, g, b) > 60:
                x0 = x
                while x < w:
                    r, g, b = px(img, w, ch, x, y)
                    if sat(r, g, b) > 50 and max(r, g, b) > 60:
                        x += 1
                    else:
                        break
                if x - x0 > 40:
                    runs.append((y, x0, x, px(img, w, ch, (x0 + x) // 2, y)))
            else:
                x += 1
    # склейка в прямоугольники по вертикали
    rects = []
    for y, x0, x1, c in runs:
        placed = False
        for rc in rects:
            if abs(rc['x0'] - x0) < 12 and abs(rc['x1'] - x1) < 12 and y - rc['y1'] <= 8:
                rc['y1'] = y
                rc['n'] += 1
                placed = True
                break
        if not placed:
            rects.append({'y0': y, 'y1': y, 'x0': x0, 'x1': x1, 'c': c, 'n': 1})
    for rc in rects:
        if rc['n'] >= 6 and rc['y1'] - rc['y0'] > 30:
            r, g, b = rc['c']
            print(f"  x={rc['x0']}..{rc['x1']} (w={rc['x1']-rc['x0']})  y={rc['y0']}..{rc['y1']} (h={rc['y1']-rc['y0']})  color=#{r:02x}{g:02x}{b:02x}")


if __name__ == '__main__':
    main()
