#!/usr/bin/env python3
"""Волна 6 (финальная): параметры динамических POST runes/<id> и сетки."""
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

    print('===== .jW("runes/" + ...): контекст после =====')
    for m in re.finditer(r'\.jW\("runes/"', data):
        a = m.end()
        print('  …', data[a:a + 300].replace('\n', ' ')[:300], '\n')

    print('===== определение d7B (постановка) =====')
    for m in list(re.finditer(r'd7B\(a,b,c\)\{', data))[:3]:
        a, b = m.start(), min(len(data), m.start() + 900)
        print('  …', deesc(data[a:b]).replace('\n', ' ')[:900], '\n')

    print('===== контекст после .gbSI() шире (с d7B) =====')
    for m in list(re.finditer(r'\.gbSI\(\)', data))[:2]:
        a = max(0, m.start() - 1200)
        print('  …', deesc(data[a:m.end() + 60]).replace('\n', ' ')[-700:], '\n')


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
    out = Path(__file__).parent / 'out6.md'
    out.write_text(buf.getvalue(), encoding='utf-8')
    print(f'written {out}')
