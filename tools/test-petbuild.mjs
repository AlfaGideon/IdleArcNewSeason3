#!/usr/bin/env node
/* Тесты автоматического сборщика питомцев (www/pet-build.js) на реальном
   systems.json и фикстурах в формате живого /api/pets.
   Запуск: node tools/test-petbuild.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const PB = require('../www/pet-build.js');
const sy = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* Фикстуры: поля как в живом ответе (см. petCard в view-game.js) */
const dragon = { character_pet_id: 1, name: 'Dragon', rarity: 'legendary', type: 'fire', is_equipped: true, special_bonus_type: 'attack_damage', special_bonus_value: 12, growth: { quality: 120, nature: 'fierce', stars: 2, mutations: [{ card_key: 'attack_damage', values: { pct: 10 } }, { card_key: 'critical_damage', values: { pct: 8 } }] }, affixes: [] };
const llamuck = { character_pet_id: 2, name: 'Llamuck', rarity: 'legendary', type: 'mystery', is_equipped: true, growth: { quality: 100, nature: 'feral', stars: 1, mutations: [{ card_key: 'pet_damage', values: { pct: 12 } }, { card_key: 'double_hit_chance', values: { pct: 6 } }] }, affixes: [] };
const patataj = { character_pet_id: 3, name: 'Patataj', rarity: 'epic', type: 'earth', is_equipped: false, growth: { quality: 110, nature: 'fierce', mutations: [{ card_key: 'attack_damage', values: { pct: 8 } }] }, affixes: [{ name: 'all_skills', value: 1 }] };
const wasp = { character_pet_id: 4, name: 'Wasp', rarity: 'uncommon', type: 'air', is_equipped: false, growth: { quality: 100, nature: 'keen', mutations: [{ card_key: 'attack_damage', values: { pct: 4 } }] }, affixes: [] };
const mole = { character_pet_id: 5, name: 'Mole', rarity: 'common', type: 'earth', is_equipped: false, growth: { quality: 100, nature: 'lucky', mutations: [{ card_key: 'gold_gain', values: { pct: 3 } }] }, affixes: [] };
const byczku = { character_pet_id: 6, name: 'Byczku', rarity: 'legendary', type: 'physical', is_equipped: false, growth: { quality: 100, nature: 'thorny', mutations: [{ card_key: 'retaliation', values: { pct: 10 } }] }, affixes: [] };
const all = [dragon, llamuck, patataj, wasp, mole];

/* Профили: стойка задаёт главный стат, класс добавляет модификаторы */
const pAgg = PB.profile(sy, 'warrior', 'aggressive');
ok(pAgg.weights.attack_damage >= pAgg.weights.pet_damage, 'aggressive: атака выше питомца');
const pBeast = PB.profile(sy, 'druid', 'beastmaster');
ok(pBeast.weights.pet_damage > pBeast.weights.attack_damage, 'beastmaster: питомец выше атаки');
const pBulw = PB.profile(sy, 'warrior', 'bulwark');
ok(pBulw.weights.retaliation > pBulw.weights.attack_damage, 'bulwark: возмездие главное');
ok(PB.profile(sy, 'warrior', 'harmony').weights.retaliation > PB.profile(sy, 'mage', 'harmony').weights.retaliation, 'класс: воин добавляет возмездие');
ok(PB.profile(sy, 'warrior', 'unknown_stance').stanceType === 'harmony', 'неизвестная стойка → harmony');

/* Нормализация живого питомца: вид по имени, ранг = индекс редкости + звёзды */
const npDragon = PB.normPet(sy, dragon);
ok(npDragon.slug === 'dragon' && npDragon.element === 'fire', 'normPet: slug/стихия дракона');
ok(PB.petRank(npDragon) === 7, 'ранг легендарного со звёздами: 5+2 = 7');
ok(npDragon.signatureStats.join('+') === 'attack_damage+critical_damage', 'сигнатура Inferno: атака+крит');
ok(npDragon.signatureHeld === false, 'без явного поля сигнатура — видовая (потенциал)');

/* Качество 120 > 100 при прочих равных (масштаб ×quality/100 из конфига) */
const clone120 = { ...dragon, character_pet_id: 11 };
const clone100 = { ...dragon, character_pet_id: 12, growth: { ...dragon.growth, quality: 100 } };
const s120 = PB.scorePet(sy, clone120, pAgg).total;
const s100 = PB.scorePet(sy, clone100, pAgg).total;
ok(s120 > s100, `качество 120 (${s120.toFixed(1)}) > 100 (${s100.toFixed(1)})`);

/* Удержанная сигнатура ценится выше потенциальной (нет ×0.85) */
const held = { ...dragon, character_pet_id: 13, growth: { ...dragon.growth, signature: 'sig_dragon' } };
ok(PB.normPet(sy, held).signatureHeld === true, 'growth.signature распознана');
ok(PB.scorePet(sy, held, pAgg).total > s120, 'удержанная сигнатура > потенциальной');

/* Подбор команды под стойку */
const recAgg = PB.recommendTeam(sy, all, pAgg, 2);
ok(recAgg.team.length === 2 && recAgg.team[0].pet.name === 'Dragon', 'aggressive: Dragon первым (Inferno, Q120)');
const recBeast = PB.recommendTeam(sy, all, pBeast, 1);
ok(recBeast.team[0].pet.name === 'Llamuck', 'beastmaster: Llamuck первым (pet+double_hit)');
const recBulw = PB.recommendTeam(sy, [...all, byczku], PB.profile(sy, 'warrior', 'bulwark'), 1);
ok(recBulw.team[0].pet.name === 'Byczku', 'bulwark: Byczku первым (attack+retaliation)');
ok(recAgg.team[0].score.reasons.length >= 1, 'обоснование выбора: причины в score.reasons');

/* Инстинкты команды */
const fourElems = [dragon, llamuck, patataj, wasp].map((p) => PB.normPet(sy, p));
ok(PB.teamInstincts(fourElems).some((i) => i.key === 'rainbow_pact'), '4 стихии → Rainbow Pact достижим');
const firePet = (id, name) => PB.normPet(sy, { character_pet_id: id, name, rarity: 'rare', type: 'fire', growth: {} });
const fourFire = [firePet(21, 'Dragon'), firePet(22, 'Diablo'), firePet(23, 'Tuptus'), firePet(24, 'Kurcze')];
ok(PB.teamInstincts(fourFire).some((i) => i.key === 'one_blood'), '4 огня → One Blood достижим');

/* Мутации: советы не повторяют уже взятые карты и идут по убыванию ценности */
const npD = PB.normPet(sy, dragon);
const adv = PB.mutationAdvice(sy, npD, pAgg, { speciesCount: { dragon: 1 }, distinctElements: 2 });
ok(!adv.some((a) => a.key === 'attack_damage' || a.key === 'critical_damage'), 'советы не дублируют взятые мутации');
ok(adv.every((a, i) => i === 0 || adv[i - 1].score >= a.score), 'советы отсортированы по ценности');

/* Перенос сигнатуры: под beastmaster Patataj выгодно взять сигнатуру Llamuck из запаса */
const teamP = [{ pet: PB.normPet(sy, patataj), score: null }];
const trs = PB.signatureTransfers(sy, teamP, all.map((p) => PB.normPet(sy, p)), pBeast);
ok(trs.length >= 1 && trs[0].donor.name === 'Llamuck', 'перенос: донор Llamuck для Patataj под beastmaster');
ok(trs[0].essence === 100, 'перенос стоит 100 эссенции (signature_transfer)');

/* Слияния: легендарный запасной не сливается, очки считаются по редкости */
const fus = PB.fusionPlan(sy, recAgg.team, recAgg.bench);
ok(fus.keepSpare && fus.keepSpare.name === 'Llamuck', 'про запас остаётся Llamuck (легендарный), а не Wasp');
const sacNames = fus.lines.flatMap((l) => l.sacrifices.map((s) => s.pet.name));
ok(!sacNames.includes('Llamuck'), 'Llamuck не в жертвах');
ok(fus.totalPoints === 3 + 1, `очки жертв Wasp(3)+Mole(1) = ${fus.totalPoints}`);

/* Офлайн-рейтинг видов: под beastmaster сверху виды с pet_damage в сигнатуре */
const rank = PB.speciesRanking(sy, pBeast);
ok(['mr-frog', 'llamuck'].includes(rank[0].slug), `beastmaster вид №1: ${rank[0].slug}`);
ok(rank.slice(0, 3).every((r) => r.sigStats.includes('pet_damage')), 'топ-3 beastmaster — все с pet_damage в сигнатуре');

console.log(`OK: ${n} проверок сборщика питомцев пройдено`);
process.exit(0);
