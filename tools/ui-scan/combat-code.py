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
