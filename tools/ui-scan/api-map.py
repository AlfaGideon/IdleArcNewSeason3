#!/usr/bin/env python3
"""Карта запросов клиента игры из main.dart.js (только код, без данных),
CORS-ответы и тексты правил. Ничего не меняет на сервере: GET и OPTIONS."""
import re, sys, urllib.request

flat = open(sys.argv[1], encoding="utf-8", errors="replace").read().replace("\n", " ")
print("== endpoints ==")
pos = [m.start() for m in re.finditer(r'bL\(\)\+"/', flat)]
for i in pos:
    print(flat[max(0, i - 60):i + 330])
    print("---")
print("count", len(pos))


def req(url, method="GET", headers=None):
    h = {"User-Agent": "Mozilla/5.0", **(headers or {})}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method, headers=h), timeout=25) as r:
            return r.status, r.headers, r.read().decode("utf-8", "replace")
    except Exception as e:
        return getattr(e, "code", type(e).__name__), getattr(e, "headers", {}) or {}, ""


print("== extra ==")
for anchor in (".coV(", '"30min"', "feed", '"/quests"', "/quests", "growth/", '/pets/"', "combat/tick", "packs="):
    hits = [m.start() for m in re.finditer(re.escape(anchor), flat)]
    print("#####", anchor, len(hits))
    for i in hits[:14]:
        if anchor == "feed":
            print("  ", flat[max(0, i - 60):i + 90])
        else:
            print("  ", flat[max(0, i - 220):i + 260])
print("== links ==")
for u in sorted(set(re.findall(r'"(https?://[^"]{0,80}(?:terms|conduct|privacy|rules)[^"]{0,40}|/(?:terms|conduct|code-of-conduct|community-rules)[^"]{0,40})"', flat))):
    print(u)
print("== cors ==")
for origin in ("null", "https://alfagideon.github.io"):
    st, h, _ = req("https://idlearc.com/api/dashboard", "OPTIONS", {"Origin": origin,
                   "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"})
    print(origin, st, h.get("access-control-allow-origin"), h.get("access-control-allow-headers"), h.get("access-control-allow-methods"))
print("== rules ==")
for p in ("terms", "terms-of-service", "conduct", "rules", "code-of-conduct"):
    st, _, body = req("https://idlearc.com/" + p)
    text = re.sub(r"<(script|style)[\s\S]*?</\1>|<[^>]+>", " ", body)
    text = re.sub(r"\s+", " ", text)
    print("--", p, st, len(text))
    for m in list(re.finditer(r"third[- ]party|\bbots?\b|automat|unofficial|macro|scripts?\b|сторонн", text, re.I))[:12]:
        print("   ..", text[max(0, m.start() - 200):m.end() + 200])
def show(tag, rx, before=300, after=500, limit=25):
    hits = list(re.finditer(rx, flat))
    print("== %s == %d" % (tag, len(hits)))
    for m in hits[:limit]:
        print("..", flat[max(0, m.start() - before):m.end() + after])
show("iP2", r"\biP2\(", 900, 200, 8)
keys = sorted(set(re.findall(r'[\(,]"([A-Za-z_]*(?:[Dd]amage|[Pp]et|[Ss]tance|[Bb]onus|[Ss]tat|[Cc]rit|[Mm]utation|[Hh]armony)[A-Za-z_]*)"[\),]', flat)))
print("== keys ==", " ".join(keys))
show("dmgkeys", r'"(?:attackDamage|petDamage|bonusStats|statBreakdown|damage_breakdown|combatStats)"', 200, 300, 30)
texts = sorted(set(t for t in re.findall(r'return ?"((?:[^"\\]|\\.){25,700})"', flat) if re.search(r"(?i)pet damage|attack damage|harmony|mutation", t) and t.isascii()))
print("== texts ==", len(texts))
for t in texts: print("-", t)
