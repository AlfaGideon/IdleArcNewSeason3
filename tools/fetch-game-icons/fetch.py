#!/usr/bin/env python3
"""Оригинальные значки игры → www/assets/game/.

Источники (официальные, публичные):
  1. https://idlearc.com/app/assets/AssetManifest.json — полный список ассетов клиента;
  2. https://idlearc.com/app/main.dart.js — строки "assets/images/…" из бандла
     (ловит имена, которые собираются в коде, например иконки активностей).

Скачиваются: images/icons/** (статы, билеты, ресурсы), images/items/** (предметы
инвентаря/хранилища/снаряжения), images/classes/** кроме skills/, монеты-рубины-яйца,
а также всё, что по имени похоже на активности (tower/raid/pass/quest/event/guild/boss/dungeon).

Результат: файлы в www/assets/game/images/… + перегенерированный
www/assets/game/manifest.js (Set путей) — по нему клиент идёт сначала за локальной
копией, потом на CDN игры, и только потом рисует запасной эмодзи.
"""
import base64
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'www' / 'assets' / 'game'
TOOLS = Path(__file__).resolve().parent
BASE = 'https://idlearc.com/app/assets/'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}
MAX_FILES = 4000
RESOURCES = ('images/coin.png', 'images/ruby.png', 'images/pet_egg.webp', 'images/pet_shard.webp')


def get(url, timeout=90):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def manifest_paths():
    raw = None
    used = None
    for u in (BASE + 'AssetManifest.json', BASE + 'AssetManifest.bin.json'):
        try:
            raw = get(u, timeout=60)
            used = u
            break
        except Exception as e:
            print(f'manifest {u}: {type(e).__name__} {e}')
    if raw is None:
        print('!! AssetManifest недоступен — беру только бандл')
        return [], None
    (TOOLS / 'asset-manifest.txt').write_bytes(raw)
    print(f'manifest: {used} ({len(raw)} bytes)')
    paths = set()
    blobs = [raw]
    try:
        j = json.loads(raw)
        if isinstance(j, dict):
            paths.update(k for k in j if isinstance(k, str))
        elif isinstance(j, str):
            try:
                j2 = json.loads(base64.b64decode(j))
                if isinstance(j2, dict):
                    paths.update(k for k in j2 if isinstance(k, str))
            except Exception:
                pass
            blobs.append(base64.b64decode(j))
    except Exception:
        pass
    for b in blobs:
        if isinstance(b, str):
            b = b.encode()
        paths.update(m.decode() for m in re.findall(rb'assets/[A-Za-z0-9_./-]+\.(?:webp|png|svg)', b))
    return sorted(paths), used


def bundle_paths():
    try:
        js = get('https://idlearc.com/app/main.dart.js', timeout=150)
    except Exception as e:
        print(f'bundle: {type(e).__name__} {e}')
        return []
    flat = re.sub(rb'\s+', b' ', js)
    imgs = sorted(set(m.decode() for m in re.findall(rb'assets/images/[A-Za-z0-9_./-]+\.(?:webp|png|svg)', flat)))
    (TOOLS / 'bundle-images.txt').write_text('\n'.join(imgs) + '\n')
    print(f'bundle images: {len(imgs)}')
    # контексты ключей активностей — чтобы вручную подобрать имена иконок
    ctx = []
    for kw in (b'tower', b'season_pass', b'guild_boss', b'dungeon', b'quests', b'events', b'raid', b'arcstone'):
        for m in list(re.finditer(re.escape(kw), flat))[:60]:
            seg = flat[max(0, m.start() - 350):m.start() + 450]
            if b'images/' in seg:
                ctx.append(seg.decode('utf-8', 'replace'))
    (TOOLS / 'act-contexts.txt').write_text('\n\n---\n\n'.join(ctx[:150]) + '\n')
    return imgs


def norm(key):  # assets/images/x.webp -> images/x.webp
    return key[7:] if key.startswith('assets/') else key.lstrip('/')


def wanted(n):  # n = images/…
    if n.startswith('images/icons/'):
        return True
    if n in RESOURCES:
        return True
    if n.startswith('images/items/'):
        return True
    if n.startswith('images/classes/') and not n.startswith('images/classes/skills/'):
        return True
    if re.search(r'images/(acts?|activities)/', n):
        return True
    if re.search(r'(tower|raid|season[-_]?pass|guild[-_]?boss|quests?|events?|dungeon|boss|arcstone)', n) and not re.search(r'images/(items|classes/skills|combat|biomes|pets)/', n):
        return True
    return False


def fetch_one(key):
    n = norm(key)
    dest = OUT / n
    if dest.exists() and dest.stat().st_size > 100:
        return True
    url = BASE + (key if key.startswith('assets/') else 'assets/' + key)
    try:
        b = get(url, timeout=45)
        if len(b) < 100:
            return False
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b)
        return True
    except Exception:
        return False


def write_manifest_js():
    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob('*')
                   if p.is_file() and p.name != 'manifest.js')
    (OUT / 'manifest.js').write_text('window.IA_GAME_ASSETS=new Set(' + json.dumps(files, ensure_ascii=False) + ');\n')
    return len(files)


def main():
    keys, _ = manifest_paths()
    keys = set(keys)
    keys.update(bundle_paths())
    selected = sorted({norm(k) for k in keys if wanted(norm(k))})
    # предел: сначала/icons и ресурсы, классы, активности, потом предметы
    if len(selected) > MAX_FILES:
        prio = [n for n in selected if not n.startswith('images/items/')]
        items = [n for n in selected if n.startswith('images/items/')]
        selected = (prio + items)[:MAX_FILES]
        print(f'обрезано до {MAX_FILES} (пропущено предметных: {len(items) - max(0, MAX_FILES - len(prio))})')
    print(f'к скачиванию: {len(selected)}')
    ok = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        for r in ex.map(fetch_one, selected):
            ok += 1 if r else 0
    total = write_manifest_js()
    print(f'скачано ok/попыток: {ok}/{len(selected)}; файлов в каталоге: {total}')
    if ok == 0:
        sys.exit('ни одного значка не скачано')


if __name__ == '__main__':
    main()
