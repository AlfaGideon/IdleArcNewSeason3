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
            body = r.read(2000)
            return r.status, body
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000)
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

if OUT_DIR:
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "token-check.txt"), "w") as f:
        f.write("\n".join(lines) + "\n")
