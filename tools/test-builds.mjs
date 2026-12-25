#!/usr/bin/env node
/* Тесты снимков сборок (www/builds-engine.js) на реальном classes.json.
   Запуск: node tools/test-builds.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const B = require('../www/builds-engine.js');
const cl = JSON.parse(readFileSync(new URL('../www/data/classes.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const w = cl.classes.warrior;
const [s1, s2] = w.trees[0].skills;
assert.ok(s1 && s2 && w.trees[0].name === 'Might', 'фикстура: первое дерево воина — Might'); n++;

/* Снимок: копия рангов, имя по умолчанию, spent */
const snap = B.makeSnapshot({ clsKey: 'warrior', level: 100, bonus: 2, ranks: { [s1.id]: 5, [s2.id]: 3 } }, '  Тест  ', 1700000000000);
ok(snap.name === 'Тест' && snap.savedAt === 1700000000000, 'makeSnapshot: имя trimmed, savedAt');
ok(B.spentOf(snap.ranks) === 8, 'spentOf = 8');
const snapNoName = B.makeSnapshot({ clsKey: 'warrior', level: 5, ranks: {} }, '', 1700000000000);
ok(snapNoName.name.length > 0 && snapNoName.bonus === 0, 'makeSnapshot: дефолтное имя и bonus 0');

/* Diff: только изменившиеся, итоги и по дереву */
const A = { clsKey: 'warrior', level: 100, bonus: 0, ranks: { [s1.id]: 5, [s2.id]: 3 } };
const B2 = { clsKey: 'warrior', level: 100, bonus: 0, ranks: { [s1.id]: 2, [s2.id]: 3 } };
const d = B.diffBuilds(cl, A, B2);
ok(d.rows.length === 1 && d.rows[0].id === s1.id && d.rows[0].delta === -3, 'diff: одна строка, дельта −3');
ok(d.totalA === 8 && d.totalB === 5 && d.delta === -3, 'diff: итоги 8→5');
ok(d.perTree.length === 1 && d.perTree[0].tree === 'Might' && d.perTree[0].a === 8 && d.perTree[0].b === 5, 'diff: подытог дерева');
const dSame = B.diffBuilds(cl, A, A);
ok(dSame.rows.length === 0 && dSame.delta === 0, 'diff одинаковых: пусто');

/* Экспорт: шапка класса/уровня + строки деревьев только с рангами */
const txt = B.exportText(cl, A, 'ru');
ok(txt.includes('Warrior') && txt.includes('8 очк'), 'экспорт: шапка с классом и очками');
ok(txt.includes(`${s1.name} x5`) && txt.includes(`${s2.name} x3`), 'экспорт: навыки с рангами');
ok(txt.includes('Might:'), 'экспорт: имя дерева');
const empty = B.exportText(cl, { clsKey: 'warrior', level: 1, bonus: 0, ranks: {} }, 'en');
ok(!empty.includes('x'), 'экспорт пустой сборки: без навыков');

/* Roundtrip: экспорт → импорт = те же ранги */
const parsed = B.parseText(cl, 'warrior', txt);
assert.deepEqual(parsed.ranks, A.ranks); n++;
ok(parsed.unknown.length === 0, 'roundtrip: неизвестных строк нет');

/* Ручные форматы и мусор */
const manual = B.parseText(cl, 'warrior', `${s1.name}: 4/5\n${s2.name} x2\nКакая-то строка\nNo Such Skill 3`);
ok(manual.ranks[s1.id] === 4 && manual.ranks[s2.id] === 2, 'импорт: форматы «Имя: N/M» и «Имя xN»');
ok(manual.unknown.some((u) => u.includes('No Such Skill')), 'импорт: неизвестный навык в unknown');
const clamped = B.parseText(cl, 'warrior', `${s1.name} 99`);
ok(clamped.ranks[s1.id] === s1.max, 'импорт: ранг клампится к max');

/* Шапка экспорта не становится «неизвестными навыками» */
const rt2 = B.parseText(cl, 'warrior', txt);
ok(!rt2.unknown.some((u) => /ур\.|bonus|очк/.test(u)), 'шапка игнорируется при импорте');

console.log(`OK: ${n} проверок снимков сборок пройдено`);
process.exit(0);
