#!/usr/bin/env node
/* Тесты справочников Фазы 3 (www/ref-engine.js) на реальном systems.json.
   Запуск: node tools/test-ref.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const R = require('../www/ref-engine.js');
const sy = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* Снапшот содержит ключи Фазы 3 (build-data пробрасывает их в systems) */
ok(!!sy.achievements && !!sy.daily_missions && !!sy.events, 'systems содержит achievements/daily_missions/events');
ok(sy.achievements.definitions.length === 59, 'достижений: 59 определений в снапшоте');
ok(!!sy.achievements.definitions[0].names.ru, 'имена достижений утончены до ru/en');

/* Очки по редкости — из achievement_points */
ok(R.pointsFor(sy, 'common') === 2 && R.pointsFor(sy, 'infernal') === 50, 'очки: common 2, infernal 50');

/* Группы достижений: категории и сумма очков за все тиры */
const groups = R.achievementGroups(sy);
ok(groups.length === 3, 'категорий достижений: 3 (generic/event/seasonal)');
const totalAll = groups.reduce((s, g) => s + g.totalPoints, 0);
ok(totalAll > 0, `суммарные очки достижений > 0 (${totalAll})`);
const lvl = groups[0].items.find((i) => i.slug === 'level');
ok(lvl && lvl.name.ru && lvl.tiers.length === 10, 'достижение level: ru-имя и 10 тиров');

/* Ежедневки под ML: цели по формуле base+coef*ML с капом */
const d1 = R.dailyAt(sy, 1);
const scrapper1 = d1.families.find((f) => f.slug === 'scrapper');
ok(scrapper1.targets[1] === 4, `scrapper T1 на ML1: ceil(3+0.08)=4 (${scrapper1.targets[1]})`);
const hunt1 = d1.families.find((f) => f.slug === 'monster_hunt');
ok(hunt1.targets[1] === 204, `monster_hunt T1 на ML1: 200+4=204 (${hunt1.targets[1]})`);
const d100 = R.dailyAt(sy, 100);
const scrap100 = d100.families.find((f) => f.slug === 'scrapper');
ok(scrap100.targets[2] === 25, `scrapper T2 на ML100: 5+0.2*100=25 (${scrap100.targets[2]})`);
ok(scrap100.targets[1] === 11, `scrapper T1 на ML100: ceil(3+0.08*100)=11 (${scrap100.targets[1]})`);
const dHuge = R.dailyAt(sy, 100000);
const scrapHuge = dHuge.families.find((f) => f.slug === 'scrapper');
ok(scrapHuge.targets[1] === 40, 'cap работает: scrapper T1 упирается в 40');

/* Слоты и тиры по ML */
ok(R.slotsAt(sy, 1) === 3 && R.slotsAt(sy, 49) === 3, 'слоты на ML<50: 3');
ok(R.slotsAt(sy, 50) === 4 && R.slotsAt(sy, 100) === 5, 'слоты: ML50 → 4, ML100 → 5');
ok(d1.tiers.find((t) => t.tier === 3).unlocked === false, 'ML1: сложный тир закрыт');
ok(d100.tiers.every((t) => t.unlocked), 'ML100: все тиры открыты');
const delver1 = d1.families.find((f) => f.slug === 'delver');
ok(delver1.unlocked === false && delver1.unlockMl === 10, 'delver закрыт до ML10');

/* Награды: скобка рубинов по ML */
ok(R.dailyAt(sy, 1).rubies[3] === 60, 'ML1 рубины T3 = 60 (скобка min_ml 1)');
ok(R.dailyAt(sy, 60).rubies[2] === 25, 'ML60 рубины T2 = 25 (скобка min_ml 50)');
ok(R.dailyAt(sy, 350).rubies[3] === 150, 'ML350 рубины T3 = 150 (скобка min_ml 300)');
ok(d1.instant[1] === 25 && d1.reroll.free_per_day === 3, 'instant finish и реролл из конфига');

/* События: типы баффов и тема */
const ev = R.eventInfo(sy);
ok(ev.buffTypes.length === 8 && ev.buffTypes.includes('pet_egg_drop_chance'), '8 типов событийных баффов');
ok(ev.minPct === 1 && ev.maxPct === 5000, 'диапазон баффа 1–5000% из конфига');

console.log(`OK: ${n} проверок справочников Фазы 3 пройдено`);
process.exit(0);
