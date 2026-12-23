#!/usr/bin/env python3
"""Волна 7: RU-названия рунных слов (24) из бандла. Отказоустойчивая."""
import io
import re
import sys
import traceback
import urllib.request
from pathlib import Path

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}


def deesc(s):
    s = s.replace('\\xd7', '×').replace('\\xab', '«').replace('\\xbb', '»')
    return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)


def main():
    raw = urllib.request.urlopen(
        urllib.request.Request('https://idlearc.com/app/main.dart.js', headers=UA),
        timeout=180).read().decode('utf-8', 'replace')
    print('bundle bytes:', len(raw))
    text = deesc(raw)
    print('decoded chars:', len(text))

    print('===== RU-слово в бандле =====')
    for needle in ['Королевский выкуп', 'Прикосновение Мидаса', 'Охотничий инстинкт', 'Аватар войны']:
        i = text.find(needle)
        print(f'--- {needle!r} idx={i} ---')
        if i >= 0:
            print(text[max(0, i - 800):i + 800].replace('\n', ' ')[:1600], '\n')

    print('===== все кандидаты: ключ рядом с кириллицей =====')
    # карта key -> RU: ищем шаблон "key"..."кириллица" вблизи
    for m in list(re.finditer(r'kings_ransom|midas_touch|hunters_instinct|grand_menagerie|world_spirit|trinity_of_blood', text))[:12]:
        a, b = max(0, m.start() - 400), min(len(text), m.end() + 500)
        seg = text[a:b].replace('\n', ' ')
        print('---', m.group(), '---')
        print(seg[:900], '\n')

    print('===== явные RU-строки слов (по ключевым словам из скринов) =====')
    for needle in ['Королевский', 'Мидаса', 'Охотничий инстинкт', 'Аватар войны', 'Великий зверинец',
                   'Дух мира', 'Троица крови']:
        for m in list(re.finditer(re.escape(needle), text))[:2]:
            a, b = max(0, m.start() - 350), min(len(text), m.end() + 350)
            print('---', needle, '---')
            print(text[a:b].replace('\n', ' ')[:750], '\n')


if __name__ == '__main__':
    real, buf = sys.stdout, io.StringIO()

    class Tee:
        def write(self, s):
            real.write(s)
            buf.write(s)

        def flush(self):
            real.flush()
    sys.stdout = Tee()
    code = 0
    try:
        main()
    except Exception:
        traceback.print_exc()
        code = 1
    finally:
        sys.stdout = real
        out = Path(__file__).parent / 'out7.md'
        out.write_text(buf.getvalue(), encoding='utf-8')
        print(f'written {out}')
    sys.exit(code)
