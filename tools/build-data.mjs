#!/usr/bin/env node
/**
 * Собирает данные приложения из официальных снапшотов:
 *   official-cache/config-game.json        — /api/config/game (CI data-refresh)
 *   official-cache/starmap-planner.json    — inline data /planners/star-map (CI)
 *   official-cache/classes-planner.json    — inline data /planners/class-skills (CI)
 *
 * Выход: www/data/*.json — прореженные, готовые для офлайн-PWA.
 * Запуск: node tools/build-data.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, 'official-cache');
const out = join(root, 'www', 'data');

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const must = (p) => { if (!existsSync(p)) { console.error('MISSING: ' + p); process.exit(1); } return read(p); };

const config = must(join(cache, 'config-game.json'));
const starmap = must(join(cache, 'starmap-planner.json'));
const classes = must(join(cache, 'classes-planner.json'));

let headers = {};
try {
  for (const line of readFileSync(join(cache, 'config.headers'), 'utf8').split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
} catch {}

mkdirSync(out, { recursive: true });
// Пишем и .json (для fetch-фолбэка/PWA), и .js с глобалом window.IA3_DATA_* —
// на file:// (APK WebView) fetch() для локальных файлов запрещён, а <script> работает.
const write = (name, obj) => {
  const s = JSON.stringify(obj);
  writeFileSync(join(out, name), s);
  const base = name.replace(/\.json$/, '');
  writeFileSync(join(out, base + '.js'), `window.IA3_DATA_${base.toUpperCase()}=${s};\n`);
  console.log(name.padEnd(18), (s.length / 1024).toFixed(1).padStart(8) + ' KB');
};

/* ------------------------------- meta ------------------------------- */
write('meta.json', {
  season: 3,
  seasonVersion: headers['x-season-version'] || null,
  versionTag: null, // заполняется ниже
  androidBuild: headers['x-latest-build-android'] || null,
  iosBuild: headers['x-latest-build-ios'] || null,
  rateLimit: headers['x-ratelimit-limit'] || null,
  builtAt: new Date().toISOString(),
  starmapRevision: starmap.revision,
  starmapVersion: starmap.version,
  classesRevision: classes.revision,
  gameVersionTag: String(config.version || '').slice(0, 200),
});

/* --------------------------- class skills --------------------------- */
// Данные инлайн-планировщика /planners/class-skills + правила из конфига.
write('classes.json', {
  tier_gates: classes.tier_gates,
  ultimate: classes.ultimate,
  levels_per_point: classes.levels_per_point,
  refund: classes.refund,
  max_level: classes.max_level,
  revision: classes.revision,
  classes: classes.classes,
  limits: classes.limits,
  caps: config.class_skill_caps,
  rules: config.class_skills_v2,
});

/* ------------------------------ star map ----------------------------- */
// Полный набор данных инлайн-планировщика /planners/star-map (v18) +
// официальные рекомендованные сборки и описания из /api/config/game.
const sm = { ...starmap };
sm.recommended_builds = config.constellations?.recommended_builds || [];
sm.families = config.constellations?.families || [];
sm.family_stats = config.constellations?.family_stats || {};
sm.goal_weights = starmap.goal_weights || config.constellations?.goal_weights || {};
sm.fee = config.constellations?.fee || null;
write('starmap.json', sm);

/* -------------------------------- gear ------------------------------- */
write('gear.json', {
  items: config.items || [],
  affixes: config.affixes || [],
  gilded_drops: config.itemization?.gilded_drops || {},
  item_type_drop_table: config.itemization?.item_type_drop_table || {},
  universal_offhand_drop_chance: config.itemization?.universal_offhand_drop_chance ?? null,
  implicit_growth: config.itemization?.implicit_growth || {},
  primary_stats: config.itemization?.primary_stats || {},
  drop_bonus_enhancement: config.itemization?.drop_bonus_enhancement || {},
  item_floor_tier_by_level: config.itemization?.item_floor_tier_by_level || {},
  item_tier_by_level: config.itemization?.item_tier_by_level || {},
});

/* -------------------------------- forge ------------------------------ */
write('forge.json', {
  itemization: config.itemization || {},
  forge: config.forge || {},
  materials: config.materials || [],
  gold: config.gold || {},
});

/* ------------------------------ systems ------------------------------ */
// Всё остальное: гемы, тринкеты, питомцы, руны, прогресс, бой, биомы.
const systems = {};
for (const k of [
  'gems', 'trinkets', 'pet_rarity_odds', 'pet_evolve', 'pet_bonuses', 'pet_affixes',
  'pet_team_affixes', 'pet_growth', 'pet_compound', 'pet_xp', 'pet_reforge',
  'pet_storage', 'pet_batch_hatch', 'runes', 'rune_words', 'rune_awakening', 'rune_scaling',
  'stat_sheet', 'combat_stances', 'retaliation', 'pack_fights', 'mastery', 'experience',
  'guide', 'dungeon_kinds', 'season_pass', 'tower', 'raids', 'convergence',
  'achievements', 'achievement_points', 'achievement_medals', 'daily_missions',
  'events', 'event_theme',
  'arcstone_milestones', 'arcstone_ascent', 'torch_slot', 'gear_set_bonuses', 'starbreaker',
  'guild_boss_retry',
]) systems[k] = config[k];
/* Достижения: оставляем только ru/en тексты и пороги тиров (полный конфиг — 12 локалей). */
if (systems.achievements && Array.isArray(systems.achievements.definitions)) {
  systems.achievements = {
    ...systems.achievements,
    definitions: systems.achievements.definitions.map((d) => ({
      slug: d.slug, category: d.category, rarity: d.rarity, metric: d.metric,
      names: { ru: d.names?.ru, en: d.names?.en },
      descriptions: { ru: d.descriptions?.ru, en: d.descriptions?.en },
      tiers: (d.tiers || []).map((t) => ({ threshold: t.threshold, rarity: t.rarity })),
    })),
  };
}
systems.biomes = config.biomes || [];
systems.monsters = (config.monsters || []).map((m) => ({
  id: m.id, name: m.name, biome_id: m.biome_id, level: m.level, monster_type: m.monster_type,
  base_hp: m.base_hp, base_damage: m.base_damage, weakness: m.weakness,
  material_slug: m.material_slug, loot_bias: m.loot_bias,
}));
systems.constellations = (config.constellations?.constellations || []).map((c) => ({
  id: c.id, name: c.name, requires: c.requires || null, face: c.face || null,
}));
systems.guide_chapters = (config.guide?.chapters || []).map((ch) => ({
  key: ch.key, until_monster_level: ch.until_monster_level, reward: ch.reward,
  goals: (ch.goals || []).map((g) => ({ key: g.key, check: g.check, value: g.value ?? null, feature: g.feature || null, side: !!g.side, reward: g.reward })),
}));
systems.guide_locks = config.guide?.locks || {};
systems.stat_sheet_note = { offline_hours: config.guide?.offline_hours ?? null };
write('systems.json', systems);

console.log('\nOK: www/data готово.');
