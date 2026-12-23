#!/usr/bin/env python3
"""Волна 7: RU-названия рунных слов (24) из бандла."""
import io
import re
import sys
import urllib.request
from pathlib import Path

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}


def deesc(s):
    s = s.replace('\\xd7', '×').replace('\\xab', '«').replace('\\xbb', '»')
    return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)


def main():
    data = urllib.request.urlopen(
        urllib.request.Request('https://idlearc.com/app/main.dart.js', headers=UA),
        timeout=180).read().decode('utf-8', 'replace')

    print('===== вхождения «Королевский выкуп» =====')
    target = 'Королевский выкуп'
    enc = ''.join('\\u%04x' % ord(c) for c in target)
    for pat in (target, enc, target.lower()):
        for m in list(re.finditer(re.escape(pat), data, re.I))[:5]:
            a, b = max(0, m.start() - 700), min(len(data), m.end() + 700)
            print(f'--- [{pat[:20]}…] ---')
            print(deesc(data[a:b]).replace('\n', ' ')[:1400], '\n')

    print('===== ключи слов рядом с кириллицей =====')
    for m in list(re.finditer(r'kings_ransom|midas_touch|hunters_instinct', data))[:8]:
        a, b = max(0, m.start() - 300), min(len(data), m.end() + 400)
        print('---', data[m.group()][:30], '---')
        print(deesc(data[a:b]).replace('\n', ' ')[:700], '\n')


if __name__ == '__main__':
    real, buf = sys.stdout, io.StringIO()

    class Tee:
        def write(self, s):
            real.write(s)
            buf.write(s)

        def flush(self):
            real.flush()
    sys.stdout = Tee()
    try:
        main()
    finally:
        sys.stdout = real
    out = Path(__file__).parent / 'out7.md'
    out.write_text(buf.getvalue(), encoding='utf-8')
    print(f'written {out}')
