#!/usr/bin/env python3
"""Волна 2: OCR кро (апскейл) + эндпоинты/строки рун из бандла."""
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / 'tmp-ref' / 'runes-183517.png'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
# кро скриншота: (y0, y1, псм)
CROPS = [
    ('gold-panel', 560, 880, '6'),
    ('title-sort', 890, 1100, '6'),
    ('hint-buttons', 1685, 1815, '6'),
    ('cards-row1', 1095, 1290, '6'),
    ('cards-row2', 1290, 1490, '6'),
    ('cards-row3', 1490, 1690, '6'),
]
RU = ['Сумка рун', 'Массовый разбор', 'Сначала', 'Фильтр', 'Сетка', 'Слово', 'Пресет', 'Запасн',
      'разместить', 'Перековать', 'Авторазбор', 'Бонусы рун', 'Рунные слова', 'Новое', 'Ур.']
EN = ['Rune bag', 'Bulk salvage', 'Newest', 'Filter', 'Rune grid', 'Rune word', 'Preset',
      'place', 'Reforge', 'Auto-salvage', 'Rune bonuses', 'Tap for details', 'Sort']


def ocr_crops():
    print('===== OCR CROPS =====')
    for name, y0, y1, psm in CROPS:
        crop = f'/tmp/crop-{name}.png'
        up = f'/tmp/up-{name}.png'
        try:
            subprocess.run(['convert', str(REF), '-crop', f'1080x{y1-y0}+0+{y0}', '+repage',
                            '-colorspace', 'Gray', '-contrast-stretch', '3%x3%',
                            '-resize', '200%', crop], check=True, capture_output=True, timeout=120)
            out = subprocess.run(['tesseract', crop, 'stdout', '-l', 'rus+eng', '--psm', psm, 'tsv'],
                                 check=True, capture_output=True, timeout=300)
            print(f'\n--- {name} (y{y0}-{y1}) ---')
            for line in out.stdout.decode('utf-8', 'replace').splitlines()[1:]:
                f = line.split('\t')
                if len(f) >= 12 and f[11].strip() and float(f[10] or 0) >= 25:
                    print(f'{float(f[10]):5.1f}  x={int(f[6])/2+0:>4.0f} y={y0+int(f[7])/2:>4.0f}  {f[11]}')
        except Exception as e:
            print(f'{name}: {type(e).__name__}: {e}')


def bundle():
    print('\n===== BUNDLE PASS 2 =====')
    try:
        data = urllib.request.urlopen(
            urllib.request.Request('https://idlearc.com/app/main.dart.js', headers=UA),
            timeout=180).read().decode('utf-8', 'replace')
    except Exception as e:
        print(f'бандл: {type(e).__name__}: {e}')
        return

    # 1) где лежат локализации: есть ли «Характеристики» в бандле
    for s in ['Характеристики', 'Снаряжение', 'Хранилище']:
        print(f'in-bundle [{s}]: {s in data}')

    # 2) все URL-подобные строки с rune
    urls = sorted(set(re.findall(r'"((?:[a-z_]+/)*rune[a-z_/-]*)"', data)))
    print('\nURL/route строки с rune:')
    for u in urls:
        print('  ', u)

    # 3) RU-строки экрана (варианты)
    print('\nRU/EN строки:')
    for s in RU + EN:
        i = data.find(s)
        if i >= 0:
            print(f'  [{s}] @{i}: …{data[max(0,i-80):i+len(s)+120]}…'.replace('\n', ' '))

    # 4) типы рун: контекст runes/types и color/primary_stat
    for key in ['runes/types', 'primary_stat', 'is_origin', 'equipped_runes', 'grid_slots',
                'unlocked_rune_preset_slots', 'rune_loadouts', 'rune_bulk_actions',
                'rune_reforge_multi_target', 'rune_awakening', 'rune_words', 'rune_scaling']:
        m = re.search(re.escape(key), data)
        if m:
            a, b = max(0, m.start() - 200), min(len(data), m.end() + 300)
            print(f'\n--- [{key}]')
            print(data[a:b].replace('\n', ' '))

    # 5) локализационные ассеты в манифесте
    print('\n===== AssetManifest: translations =====')
    try:
        raw = urllib.request.urlopen(
            urllib.request.Request('https://idlearc.com/app/assets/AssetManifest.json', headers=UA),
            timeout=60).read().decode('utf-8', 'replace')
        for m in sorted(set(re.findall(r'"([^"]*(?:l10n|lang|locale|translation|\.arb)[^"]*)"', raw, re.I))):
            print('  ', m)
    except Exception as e:
        print('  manifest:', type(e).__name__, e)


if __name__ == '__main__':
    class Tee:
        def __init__(self, *st):
            self.st, self.buf = st, []

        def write(self, s):
            for x in self.st:
                x.write(s)
            self.buf.append(s)

        def flush(self):
            for x in self.st:
                x.flush()

    real = sys.stdout
    tee = Tee(real)
    sys.stdout = tee
    ocr_crops()
    bundle()
    sys.stdout = real
    out = Path(__file__).parent / 'out2.md'
    out.write_text(''.join(tee.buf), encoding='utf-8')
    print(f'written {out}')
