"""Фрагменты официального бандла про экран боя и список боевых картинок."""
import re, sys, urllib.request

src = open(sys.argv[1], encoding="utf-8", errors="replace").read().replace("\n", " ")
for key in ["images/combat/", "ms_until_next_attack", "ms_between_attacks", "attack_interval", "pet_damage", "combat-orb-ring", "combat-arena-plinth", "attack-druid", "damage_dealt", "monster_killed"]:
    hits = [m.start() for m in re.finditer(re.escape(key), src)]
    print(f"##### {key} {len(hits)}")
    last = -5000
    shown = 0
    for i in hits:
        if i - last < 1500:
            continue
        last = i
        print("   " + src[max(0, i - 700):i + 900])
        shown += 1
        if shown >= 6:
            break
print("##### defs")
for pat in [r"B\.a9[ABC]\s?=", r"B\.aZ[5-9a-j]\s?=", r"B\.iF\s?=", r"A\.kn\.prototype", r"A\.kn=function", r"function kn\(", r"\ba9A[=:]", r"A\.aqh\b", r"pet-strike-", r"\.fQN\b", r"A\.b_W", r"A\.av7"]:
    for m in list(re.finditer(pat, src))[:4]:
        print("=== " + pat + "   " + src[max(0, m.start() - 200):m.start() + 700])
import json
lists = {m.group(1): m.group(2) for m in re.finditer(r"B\.(\w+)=s\(\[([\d,]{300,})\],t\.Y\)", src)}
atl = {}
for m in re.finditer(r"B\.(\w+)=new A\.mr\((\d+),B\.(\w+)\)", src):
    atl[m.group(1)] = [int(m.group(2)), lists.get(m.group(3), "")]
print("##### atlas")
for m in re.finditer(r'new A\.kn\("([\w-]+)",([^,]+),(![01]),(![01]),(\d+),[^,]+,B\.(\w+),(\d+),(\d+),(\d+),B\.(\w+),(-?\d+),(-?\d+),(\d+)', src):
    g = m.groups()
    a = atl.get(g[5], [0, ""])
    print("ATLAS " + json.dumps({"name": g[0], "base": g[1].strip('"'), "args": [g[4]] + list(g[6:]), "h": a[0], "f": [int(v) for v in a[1].split(",") if v]}))
for pat in [r"\.d\[\w\*6", r"\*6\b.{0,60}\.d\b", r"\.length/6|B\.c\.c6\([\w.]+,6\)|,6\)\)", r"FlipbookMotes\.", r"FlipbookTurn\.", r"\bUDARS|\\u0423\\u0414\\u0410\\u0420|УДАРОВ", r"A\.zh\?\"assets/images/combat/pet-strike"]:
    for m in list(re.finditer(pat, src))[:5]:
        print("=== " + pat + "   " + src[max(0, m.start() - 900):m.start() + 1100])
import json
print("##### names")
defs = {}
for m in re.finditer(r'\b(g[\w$]+)\(\)\{return"((?:[^"\\]|\\.)*)"\}', src):
    v = re.sub(r"\\u([0-9a-fA-F]{4})", lambda x: chr(int(x.group(1), 16)), m.group(2))
    defs.setdefault(m.group(1), []).append(v)
pairs = {}
for k, v in defs.items():
    if re.match(r"g(a[78]|a9|bi|Bi)", k) and len(v) > 1:
        en = [x for x in v if x.isascii()]
        ru = [x for x in v if re.search("[А-Яа-я]", x) and not re.search("[ієїўІЄЇЎ]", x)]
        if en and ru:
            pairs[en[0]] = ru[0]
print("PAIRS " + json.dumps(pairs, ensure_ascii=False))
def esc(t): return "".join("\\u%04x" % ord(c) if ord(c) > 127 else c for c in t)
for key in [esc("Ядовитая жаба"), esc("Пустынный скорпион"), "Ядовитая жаба", "\"Poison Toad\"", "Desert Scorpion"]:
    for m in list(re.finditer(re.escape(key), src))[:3]:
        print("=== " + key + "   " + src[max(0, m.start() - 1500):m.start() + 1500])
for url in ["https://idlearc.com/app/assets/AssetManifest.bin.json", "https://idlearc.com/app/assets/AssetManifest.json"]:
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read()
        if b".bin" in url.encode():
            import base64, json
            raw = base64.b64decode(json.loads(raw))
        names = sorted(set(re.findall(rb"assets/(?:images|sounds)/combat[^\x00-\x1f\"]*?\.(?:webp|png|json)", raw)))
        print(f"##### assets {url} {len(names)}")
        for n in names:
            print(n.decode("utf-8", "replace"))
    except Exception as e:
        print(f"##### {url} failed: {type(e).__name__}")
