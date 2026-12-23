#!/usr/bin/env python3
"""Разведка эталонного экрана «Руны» (официальные источники).

1) OCR скриншотов tmp-ref/*.png (tesseract + русский) — тексты и координаты;
2) бандл игры idlearc.com/app/main.dart.js — официальные строки/механики рун
   (RU+EN), ключи ответа /api/runes, структура виджетов.

Всё печатается в лог workflow (только публичные страницы, без кредов).
"""
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'tmp-ref'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
KEYS = [
    # руны: механики, сумка, разбор, перековка, слова
    'rune_bag', 'inventory_runes', 'stats_summary', 'active_rune_words', 'rune_dust',
    'runic_cores', 'total_rune_count', 'max_runes', 'auto_salvaged_runes', 'runes_capped',
    'mark-seen', 'reforge', 'salvage', 'bulk', 'Сумка рун', 'Массовый разбор', 'Перековать',
    'Авторазбор', 'Бонусы рун', 'Сетка рун', 'Рунные слова', 'rune_word', 'rune_shape',
    'upgrade_cost', 'rune_type', 'grid_slot', 'small_runes',
]


def ocr():
    imgs = sorted(REF.glob('*.png')) + sorted(REF.glob('*.jpg'))
    if not imgs:
        print('OCR: нет скриншотов в tmp-ref/')
        return
    for p in imgs:
        print(f'\n===== OCR {p.name} =====')
        try:
            # тёмная тема: инвертируем и повышаем контраст перед распознаванием
            prep = '/tmp/ocr-prep.png'
            subprocess.run(['convert', str(p), '-colorspace', 'Gray', '-contrast-stretch', '2%x2%', prep],
                           check=True, capture_output=True, timeout=120)
            out = subprocess.run(
                ['tesseract', prep, 'stdout', '-l', 'rus+eng', '--psm', '6', 'tsv'],
                check=True, capture_output=True, timeout=300)
            text = out.stdout.decode('utf-8', 'replace')
            for line in text.splitlines()[1:]:
                f = line.split('\t')
                if len(f) >= 12 and f[11].strip() and int(float(f[10] or 0)) >= 30:
                    # conf  x   y   w   h  text
                    print(f'{f[10]:>4}  x={f[6]:>4} y={f[7]:>4} w={f[8]:>3} h={f[9]:>3}  {f[11]}')
        except FileNotFoundError as e:
            print(f'OCR пропущен: {e}')
            return
        except Exception as e:
            print(f'OCR ошибка {p.name}: {type(e).__name__}: {e}')


def bundle():
    url = 'https://idlearc.com/app/main.dart.js'
    print(f'\n===== BUNDLE {url} =====')
    try:
        req = urllib.request.Request(url, headers=UA)
        data = urllib.request.urlopen(req, timeout=180).read().decode('utf-8', 'replace')
    except Exception as e:
        print(f'бандл недоступен: {type(e).__name__}: {e}')
        return
    print(f'bundle size: {len(data)}')
    (Path(__file__).parent / 'main.dart.js.head.txt').write_text(data[:200000], encoding='utf-8')
    seen = set()
    for key in KEYS:
        for m in re.finditer(re.escape(key), data):
            a, b = max(0, m.start() - 220), min(len(data), m.end() + 260)
            ctx = data[a:b].replace('\n', ' ')
            h = hash(ctx[:120])
            if h in seen:
                continue
            seen.add(h)
            print(f'\n--- [{key}] @{m.start()}')
            print(ctx)
            break  # первый контекст на ключ


class Tee:
    def __init__(self, *streams):
        self.streams = streams
        self.buf = []

    def write(self, s):
        for st in self.streams:
            st.write(s)
        self.buf.append(s)

    def flush(self):
        for st in self.streams:
            st.flush()


if __name__ == '__main__':
    import io
    out = Path(__file__).parent / 'out.md'
    tee = Tee(sys.stdout, io.StringIO())
    _real = sys.stdout
    sys.stdout = tee
    print('=== study: OCR ===')
    ocr()
    print('\n=== study: bundle ===')
    bundle()
    print('\n=== study: done ===')
    sys.stdout = _real
    out.write_text(''.join(tee.buf), encoding='utf-8')
    print(f'written: {out} ({out.stat().st_size} bytes)')
    sys.exit(0)
