#!/usr/bin/env python3
"""Проверка токена из Secret IDLEARC_TOKEN против официального API.

Secret может содержать либо голый токен, либо весь JSON ответа логина —
извлекаем внутренний токен и дёргаем read-эндпоинты. Печатает только
статусы и ИМЕНА ключей ответа (без значений — в логи не попадают PII).
"""
import json
import os
import sys
import urllib.error
import urllib.request

# Результат кладём и в stdout, и в артефакты (логи GitHub недоступны
# через API не сразу — файл в ветке ui-scan надёжнее).
OUT_DIR = os.environ.get("SCAN_OUT", "")
lines = []


def say(msg):
    print(msg)
    lines.append(msg)


raw = (os.environ.get("IDLEARC_TOKEN") or "").strip()
if not raw:
    say("IDLEARC_TOKEN: not set — skip")
    if OUT_DIR:
        os.makedirs(OUT_DIR, exist_ok=True)
        with open(os.path.join(OUT_DIR, "token-check.txt"), "w") as f:
            f.write("\n".join(lines) + "\n")
    sys.exit(0)

picked = raw
keys = None
how = "raw"
try:
    o = json.loads(raw)
    if isinstance(o, dict):
        keys = list(o.keys())

        def pick(d, prefix=""):
            for k in ("token", "auth_token", "access_token", "jwt", "api_token"):
                v = d.get(k)
                if isinstance(v, str) and len(v) > 20:
                    return prefix + k, v
            return None, None

        k, v = pick(o)
        if not k and isinstance(o.get("data"), dict):
            k2, v2 = pick(o["data"], "data.")
            if k2:
                k, v = k2, v2
        if not k:
            for kk, vv in o.items():
                if isinstance(vv, str) and len(vv) > 40 and not any(
                    c.isspace() for c in vv
                ):
                    k, v = kk + " (strval)", vv
                    break
        if k:
            picked, how = v, k
except Exception as e:
    say(f"secret: not JSON ({type(e).__name__}) — using raw")

say(f"secret: len={len(raw)} json_keys={keys}")
say(f"picked: how={how} len={len(picked)} head3={picked[:3]}")
try:
    _o = json.loads(raw)
    _u = _o.get("user")
    if isinstance(_u, dict):
        say(f"user keys: {sorted(_u.keys())}")
        # Только булевы «есть/нет» — по ним видно, какие гейты
        # (верификация почты, онбординг, бан) держат роутинг.
        for fk in (
            "email_verified_at",
            "terms_accepted_at",
            "code_of_conduct_accepted_at",
            "active_character_id",
            "banned_at",
            "season_transition_pending",
            "chat_rules_accepted_at",
        ):
            say(f"user.{fk} set: {_u.get(fk) is not None}")
except Exception:
    pass


BROWSER_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def probe(path):
    # Без браузерного User-Agent Cloudflare отвечает 403 даже публичным
    # эндпоинтам (проверено: python-urllib → cloudflare_error).
    req = urllib.request.Request(
        "https://idlearc.com" + path,
        headers={
            "Authorization": "Bearer " + picked,
            "Accept": "application/json",
            "User-Agent": BROWSER_UA,
            "Accept-Language": "ru-RU,ru;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception as e:
        return "ERR", str(e).encode()


for p in ("/api/dashboard", "/api/profile", "/api/config/game"):
    st, body = probe(p)
    extra = ""
    if isinstance(body, bytes):
        try:
            j = json.loads(body)
            if isinstance(j, dict):
                extra = " keys=" + ",".join(sorted(j.keys())[:40])
            elif isinstance(j, list):
                extra = f" list[{len(j)}]"
        except Exception:
            txt = body.decode("utf-8", "replace").replace("\n", " ")
            extra = " " + txt[:100]
    say(f"{p} -> {st}{extra}")

# Схема dashboard: имена всех полей и типы. Значения — только у чисел с
# «игровыми» именами (уровни, валюты, опыт); строки не печатаются.
import re
NUM = re.compile(r"level|lvl|gold|rub|egg|arcstone|xp|exp|monster|essence|stone|ticket|health|score", re.I)


def schema(v, path, depth):
    if isinstance(v, dict):
        if depth > 2:
            say(f"  {path}: object")
            return
        for k in sorted(v):
            schema(v[k], f"{path}.{k}" if path else k, depth + 1)
    elif isinstance(v, list):
        say(f"  {path}: list[{len(v)}]")
        if v and depth <= 2:
            schema(v[0], path + "[0]", depth + 1)
    else:
        show = isinstance(v, (int, float)) and NUM.search(path)
        say(f"  {path}: {type(v).__name__}" + (f" = {v}" if show else ""))


st, body = probe("/api/dashboard")
say(f"== dashboard schema ({st}) ==")
try:
    schema(json.loads(body), "", 0)
except Exception as e:
    say(f"schema failed: {type(e).__name__}")

# Только структура (имена полей и типы) остальных read-эндпоинтов игры.
for p in ("combat/tick", "combat/tick/status", "guild", "pets", "boss-fight/status", "tower/status", "dungeon", "season-pass", "guide", "inventory?page=1"):
    st, body = probe("/api/" + p)
    say(f"== schema {p} ({st}) ==")
    try:
        schema(json.loads(body), "", 0)
    except Exception as e:
        say(f"schema failed: {type(e).__name__}")

# Форма записи инвентаря и доступность картинок (адреса, которые строит приложение).
try:
    st, body = probe("/api/inventory?page=1")
    first = json.loads(body)["characterItemsPaginated"]["data"][0]
    say("inventory row keys: " + ",".join(sorted(first)))
    st, body = probe("/api/dashboard")
    d = json.loads(body)
    paths = [d["characterEquippedItems"][0]["image"], d["characterPets"][0]["image"],
             d["currentMonsterInstance"]["monster"]["image"]]
    st, body = probe("/api/tower/status")
    paths.append(json.loads(body)["boss"]["image"])
    for p in paths:
        url = "https://idlearc.com/app/assets/assets/images/" + re.sub(r"^/?(static/)?images/", "", p)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=25) as r:
                say(f"img {p} -> {r.status} {r.headers.get('content-type')} corp={r.headers.get('cross-origin-resource-policy')}")
        except Exception as e:
            say(f"img {p} -> {type(e).__name__} {getattr(e, 'code', '')}")
except Exception as e:
    say(f"extra check failed: {type(e).__name__}")

# Глубокая структура (только имена полей и типы) для рун, самоцветов, навыков.
def deep(v, path, depth=0):
    if isinstance(v, dict):
        keys = sorted(v)
        if len(keys) > 3 and all(k.isdigit() for k in keys):
            keys = keys[:1]
        for k in keys:
            if depth > 4:
                say(f"  {path}: object")
                return
            deep(v[k], f"{path}.{k}" if path else k, depth + 1)
    elif isinstance(v, list):
        say(f"  {path}: list[{len(v)}]")
        if v:
            deep(v[0], path + "[0]", depth + 1)
    else:
        say(f"  {path}: {type(v).__name__}")


for p in ("gems", "mastery", "masteries", "gems/inventory", "characters/skills"):
    st, body = probe("/api/" + p)
    say(f"== deep {p} ({st}) ==")
    try:
        deep(json.loads(body), "")
    except Exception as e:
        say(f"deep failed: {type(e).__name__}")
try:
    d = json.loads(probe("/api/dashboard")[1])
    say("== deep dashboard-part ==")
    say("all keys: " + ",".join(sorted(d)))
    for k in sorted(d):
        if re.search(r"gem|master|skill|class|constell|starmap|material|fragment|essence", k, re.I) and not k.startswith("classChange"):
            deep(d[k], k, 1)
    # игровой конфиг публичный — пишем нужные ветки целиком
    c = json.loads(probe("/api/config/game")[1])
    keep = {k: v for k, v in c.items() if re.search(r"rune|gem|master|class|skill|material|essence|fragment|forge|code_of_conduct", k, re.I)}
    if OUT_DIR:
        os.makedirs(OUT_DIR, exist_ok=True)
        with open(os.path.join(OUT_DIR, "config-part.json"), "w") as f:
            json.dump(keep, f, ensure_ascii=False, separators=(",", ":"))
except Exception as e:
    say(f"part failed: {type(e).__name__}")

if OUT_DIR:
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "token-check.txt"), "w") as f:
        f.write("\n".join(lines) + "\n")

# состояние звёздной карты (только игровые данные билда)
st, body = probe("/api/constellations")
if OUT_DIR:
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "constellations.json"), "wb") as f:
        f.write(body)
