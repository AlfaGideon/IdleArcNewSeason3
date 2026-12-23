#!/usr/bin/env python3
"""Волна 5 (последняя): опции фильтра, эндпоинт постановки, авторазбор рун."""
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

    print('===== опции (все return-вхождения функций) =====')
    for fn in ['gcul', 'gcdO', 'gac_', 'gcdN', 'gcdJ', 'gcrV', 'gctj', 'gcth', 'gcti', 'grb']:
        for m in re.finditer(re.escape(fn) + r'\(\)\{return"((?:[^"\\]|\\.)*)"', data):
            print(f'  [{fn}] {deesc(m.group(1))[:150]}')

    print('\n===== jW("runes/...") с параметрами =====')
    for m in re.finditer(r'\.jW\("runes/[^"]*"(?:,[^;]{0,220})?', data):
        s = m.group(0).replace('\n', ' ')
        print('  ', s[:260])

    print('\n===== места вызова постановки (gbSI/gab3 рядом с jW) =====')
    for key in ['.gbSI()', '.gab3()', '.gcte()', '.gcsu()']:
        for m in list(re.finditer(re.escape(key), data))[:3]:
            a, b = max(0, m.start() - 500), min(len(data), m.end() + 200)
            ctx = data[a:b].replace('\n', ' ')
            calls = re.findall(r'\.jW\("[^"]+"|\.cOF\("[^"]+"', ctx)
            print(f'  {key} → вызовы: {calls} | …{ctx[-260:]}')

    print('\n===== авторазбор рун (rune_auto_salvage) =====')
    for m in list(re.finditer(r'rune_auto_salvage', data))[:6]:
        a, b = max(0, m.start() - 150), min(len(data), m.end() + 350)
        print('  …', deesc(data[a:b]).replace('\n', ' ')[:480], '\n')

    print('\n===== bulk-upgrade/drain/awaken параметры =====')
    for key in ['runes/bulk-upgrade', 'runes/bulk-drain', 'runes/bulk-awaken', 'runes/grid/empty',
                'runes/grid/unlock', 'runes/words/clear', 'runes/words/lock']:
        i = data.find(key)
        if i >= 0:
            print(f'  [{key}] …', data[max(0, i - 160):i + 240].replace('\n', ' ')[:400])


if __name__ == '__main__':
    import io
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
    out = Path(__file__).parent / 'out5.md'
    out.write_text(buf.getvalue(), encoding='utf-8')
    print(f'written {out}')
