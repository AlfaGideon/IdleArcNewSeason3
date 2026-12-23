#!/usr/bin/env python3
"""Волна 3: инверсия кро заголовка + поиск RU-локализации + контекст equip/move."""
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'tmp-ref' / 'runes-183517.png'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
BASE = 'https://idlearc.com/app/assets/'


def get(url, timeout=90):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def ocr_band():
    print('===== OCR band y890-1100 (инверсия) =====')
    for name, y0, y1 in [('title', 890, 1100), ('gold2', 560, 880)]:
        crop, up = f'/tmp/c-{name}.png', f'/tmp/u-{name}.png'
        subprocess.run(['convert', str(REF), '-crop', f'1080x{y1-y0}+0+{y0}', '+repage',
                        '-colorspace', 'Gray', '-negate', '-contrast-stretch', '5%x5%',
                        '-resize', '220%', up], check=True, capture_output=True, timeout=120)
        for psm in ('6', '4'):
            out = subprocess.run(['tesseract', up, 'stdout', '-l', 'rus+eng', '--psm', psm, 'tsv'],
                                 check=True, capture_output=True, timeout=300)
            rows = []
            for line in out.stdout.decode('utf-8', 'replace').splitlines()[1:]:
                f = line.split('\t')
                if len(f) >= 12 and f[11].strip() and float(f[10] or 0) >= 30:
                    rows.append(f'{float(f[10]):5.1f}  y={y0+int(f[7])/2.2:>4.0f} x={int(f[6])/2.2:>4.0f}  {f[11]}')
            if rows:
                print(f'\n--- {name} psm{psm} ---')
                print('\n'.join(rows))


def l10n():
    print('\n===== LOCALES =====')
    raw = None
    for u in (BASE + 'AssetManifest.json', BASE + 'AssetManifest.bin.json'):
        try:
            raw = get(u, 60).decode('utf-8', 'replace')
            print(f'manifest ok: {u} ({len(raw)})')
            break
        except Exception as e:
            print(f'{u}: {type(e).__name__}')
    if not raw:
        return
    # все ассеты с локализационным видом
    cands = sorted(set(re.findall(r'"([^"]+)"', raw)))
    loc = [c for c in cands if re.search(r'l10n|lang|locale|translat|messages|arb|/ru|ru\.|russian', c, re.I)]
    print('лок-ассеты:', *loc[:40], sep='\n  ')
    # пробуем забрать вероятные файлы локализации
    for c in loc[:10]:
        if not re.search(r'\.(json|arb|js)$', c):
            continue
        try:
            data = get(BASE + c, 60).decode('utf-8', 'replace')
            print(f'\n--- {c} ({len(data)}) ---')
            Path(__file__).parent.joinpath('l10n-' + Path(c).name).write_text(data, encoding='utf-8')
            for m in re.finditer(r'.{0,60}(?:рун|Рун|разбор|Переков|Сетк|Сумк).{0,80}', data):
                print('  ', m.group(0).replace('\n', ' ')[:160])
        except Exception as e:
            print(f'  {c}: {type(e).__name__}')


def bundle():
    print('\n===== BUNDLE PASS 3: equip/move/ru =====')
    try:
        data = get('https://idlearc.com/app/main.dart.js', 180).decode('utf-8', 'replace')
    except Exception as e:
        print('бандл:', type(e).__name__, e)
        return

    # RU в экранированном виде?
    esc = '\\u0425\\u0430\\u0440'  # Хар
    print('escaped-RU in bundle:', esc in data)
    if esc in data:
        # декодируем все \uXXXX в бандле не трогая структуру — ищем рунные строки
        def deesc(s):
            return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)
        # ищем по декодированному на лету: сканируем окна
        hits = 0
        for m in re.finditer(r'\\u0420\\u0443\\u043d|\\u0441\\u0443\\u043c\\u043a|\\u043c\\u0430\\u0441\\u0441', data):
            a, b = max(0, m.start() - 100), min(len(data), m.end() + 150)
            print('  RU-фрагмент:', deesc(data[a:b]).replace('\n', ' ')[:220])
            hits += 1
            if hits >= 12:
                break

    # контекст equip
    for key in ['Failed to equip rune', 'rune_placed', 'bulk-salvage', 'grid/copy', 'words/select']:
        i = data.find(key)
        if i >= 0:
            print(f'\n--- [{key}]')
            print(data[max(0, i - 350):i + 450].replace('\n', ' '))


if __name__ == '__main__':
    real = sys.stdout
    import io
    buf = io.StringIO()

    class Tee:
        def write(self, s):
            real.write(s)
            buf.write(s)

        def flush(self):
            real.flush()
    sys.stdout = Tee()
    try:
        ocr_band()
        l10n()
        bundle()
    finally:
        sys.stdout = real
    out = Path(__file__).parent / 'out3.md'
    out.write_text(buf.getvalue(), encoding='utf-8')
    print(f'written {out}')
