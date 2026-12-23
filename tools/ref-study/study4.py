#!/usr/bin/env python3
"""Волна 4: полный RU-дамп строк рун + все эндпоинты + OCR заголовка (3 конфига)."""
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'tmp-ref' / 'runes-183517.png'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
KEYS = ('рун', 'Рун', 'пресет', 'Пресет', 'разбор', 'Разбор', 'переков', 'Переков', 'сумк', 'Сумк',
        'сетк', 'Сетк', 'слов', 'Слов', 'фильтр', 'Фильтр', 'сначала', 'Сначала', 'нажми', 'Нажми',
        'аффи', 'Аффи', 'вид', 'элем', 'самоцвет', 'Массов', 'массов', 'улучш', 'Пробужд', 'пробужд',
        'смена', 'Смена', 'обмен', 'Обмен', 'случайн', 'Случайн')


def deesc(s):
    s = s.replace('\\xd7', '×')
    return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)


def ocr():
    print('===== OCR title band =====')
    bands = [('a', 900, 1010, '7', False), ('b', 900, 1010, '6', True),
             ('c', 1010, 1100, '6', False), ('d', 1010, 1100, '6', True)]
    for name, y0, y1, psm, neg in bands:
        img = f'/tmp/o4-{name}.png'
        cmd = ['convert', str(REF), '-crop', f'1080x{y1-y0}+0+{y0}', '+repage',
               '-colorspace', 'Gray', '-contrast-stretch', '4%x4%', '-resize', '300%']
        if neg:
            cmd.insert(-1, '-negate')
        cmd.append(img)
        try:
            subprocess.run(cmd, check=True, capture_output=True, timeout=120)
            out = subprocess.run(['tesseract', img, 'stdout', '-l', 'rus+eng', '--psm', psm],
                                 check=True, capture_output=True, timeout=300)
            txt = out.stdout.decode('utf-8', 'replace').strip()
            if txt:
                print(f'\n--- band {name} psm{psm} neg={neg} ---')
                print(txt[:600])
        except Exception as e:
            print(f'{name}: {type(e).__name__}')


def bundle():
    print('\n===== BUNDLE PASS 4 =====')
    try:
        data = urllib.request.urlopen(
            urllib.request.Request('https://idlearc.com/app/main.dart.js', headers=UA),
            timeout=180).read().decode('utf-8', 'replace')
    except Exception as e:
        print('бандл:', type(e).__name__, e)
        return

    # 1) все эндпоинты: jW("...") POST, cOF("...") GET, +"..." рядом с runes
    posts = sorted(set(re.findall(r'\.jW\("([^"]+)"', data)))
    gets = sorted(set(re.findall(r'\.cOF\("([^"]+)"', data)))
    print('POST (jW):', *['  ' + p for p in posts if 'rune' in p or 'grid' in p], sep='\n')
    print('GET (cOF):', *['  ' + g for g in gets if 'rune' in g or 'grid' in g], sep='\n')
    more = sorted(set(re.findall(r'"((?:admin/)?runes/[a-z-]+)"', data)))
    print('runes/* все:', *['  ' + m for m in more], sep='\n')

    # 2) RU-строки: сканируем литералы return"..." и декодируем
    print('\n--- RU-строки по ключам ---')
    seen = set()
    for m in re.finditer(r'return"((?:[^"\\]|\\.)*)"', data):
        lit = m.group(1)
        if '\\u' not in lit and '\\xd' not in lit:
            continue  # русские у нас только в экранированном виде
        s = deesc(lit)
        if not any(k in s for k in KEYS):
            continue
        if s in seen:
            continue
        seen.add(s)
        ctx = data[max(0, m.start() - 60):m.start()]
        fn = re.findall(r'([A-Za-z_$][\w$]*)\(\)', ctx)
        print(f'  [{fn[-1] if fn else "?"}] {s[:180]}')

    # 3) контекст перековки (reforge-active) и заголовка панели слова
    for key in ['reforge-active', 'rune-details-header', 'word_key', 'rune_ids']:
        i = data.find(key)
        if i >= 0:
            print(f'\n--- [{key}]')
            print(data[max(0, i - 250):i + 350].replace('\n', ' ')[:600])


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
        ocr()
        bundle()
    finally:
        sys.stdout = real
    out = Path(__file__).parent / 'out4.md'
    out.write_text(buf.getvalue(), encoding='utf-8')
    print(f'written {out}')
