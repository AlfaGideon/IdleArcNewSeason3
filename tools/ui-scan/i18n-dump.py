"""Словарь строк официального клиента: имя геттера -> все языки (как в бандле).
И фрагменты кода вокруг экрана характеристик и премиума."""
import json, re, sys

src = open(sys.argv[1], encoding="utf-8", errors="replace").read().replace("\n", " ")
out = sys.argv[2]

def dec(s):
    return re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s).replace('\\"', '"')

defs = {}
# простые строки и строки с параметрами: name(a,b){return"..."+a+"..."}
for m in re.finditer(r'(?<![\w$])([\w$]{2,8})\(([a-z,]*)\)\{return((?:\s*(?:"(?:[^"\\]|\\.)*"|[a-z]|\+|A\.[\w$]+\([a-z,]*\)))+)\}', src):
    if '"' in m.group(3):
        defs.setdefault(m.group(1), []).append(dec(m.group(3).strip()))
cyr = {k: v for k, v in defs.items() if any(re.search("[А-Яа-я]", x) for x in v)}
json.dump(cyr, open(out + "/i18n.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("strings", len(cyr))

with open(out + "/stats-code.txt", "w") as f:
    for key in ['"insight"', '"unbroken"', 'new A.aDS(', '.gQk()', '.gazz()', '"petShard"', '"combinedStr"', '"druidConversion"', '"guildFlat"', '"premium/', '/premium/', '"gear_score"', '"bonusStats"', '"primaryStats"', '"criticalStrikeChance"', '"doubleHitChance', '"areaDamage"', '"lifeOnHit"', '"petDamageTrueMultiplier"', '"totalRuneDropChance"', '"premium_status"', '"is_premium"', '"premium_expires']:
        hits = [m.start() for m in re.finditer(re.escape(key), src)]
        f.write(f"##### {key} {len(hits)}\n")
        last = -9000
        shown = 0
        for i in hits:
            if i - last < 3000:
                continue
            last = i
            f.write("=== " + src[max(0, i - 1500):i + 2500] + "\n")
            shown += 1
            if shown >= 5:
                break

with open(out + "/realm-code.txt", "w") as f:
    paths = set(re.findall(r'(?:A\.[\w$]{1,4}\(|\+"/|"(?:GET|POST|PATCH|PUT|DELETE)",)"?([a-z][a-z0-9-]*(?:/[a-z0-9_-]*)*(?:\?[a-z_=&0-9]*)?)"', src))
    f.write("== paths ==\n" + "\n".join(sorted(p for p in paths if "/" in p or re.search("player|profile|realm|charac|leader|rank", p))) + "\n")
    for key in ['star-map', 'friend-view', 'd3Y(', '"character/', '"character"', 'ranking-data', 'realm/status', 'realm/switch', 'realm/', '"X-', 'player-profile', 'players/', '/profile', 'profile/', '"seasonal_character', '"permanent_character', 'parked']:
        hits = [m.start() for m in re.finditer(re.escape(key), src)]
        f.write(f"##### {key} {len(hits)}\n")
        last, shown = -9000, 0
        for i in hits:
            if i - last < 1500:
                continue
            last = i
            f.write("=== " + src[max(0, i - 600):i + 900] + "\n")
            shown += 1
            if shown >= 6:
                break
