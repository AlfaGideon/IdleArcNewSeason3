#!/usr/bin/env python3
"""Извлечение широких контекстов вокруг якорей в main.dart.js.

grep -oE с .{0,N} на 26MB-файле виснет (квадратичный разбор одной
строки) — вместо этого: find() по якорю + срез окна. Вывод — только
код вокруг (без каких-либо серверных данных).
"""
import sys


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "main.dart.js"
    with open(path, encoding="utf-8", errors="replace") as f:
        flat = f.read().replace("\n", " ")

    anchors = [
        ('J.h(m.a,"auth_token")', 80, 500),
        ('gcEm().h(0,"user")', 120, 500),
        ('d_o(B.xE)', 350, 150),
        ('email_verified_at")==null?18:20', 250, 350),
        ("new A.aPH(", 250, 350),
        ('gcEm().aa(0,"user")', 150, 450),
    ]

    for anchor, before, after in anchors:
        if anchor is None:
            continue
        print("== FLAT context around: %s ==" % anchor)
        start = 0
        shown = 0
        while shown < 5:
            i = flat.find(anchor, start)
            if i < 0:
                if shown == 0:
                    print("(no matches)")
                break
            lo = max(0, i - before)
            hi = min(len(flat), i + len(anchor) + after)
            print(flat[lo:hi])
            print("---")
            start = i + 1
            shown += 1
        sys.stdout.flush()


if __name__ == "__main__":
    main()
