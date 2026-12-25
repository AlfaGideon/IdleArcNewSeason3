/* Экран боя «как в игре»: табличка монстра, арена с постаментом, питомцем и
   анимацией ударов. Сервер опрашивается в ритме атак — как в официальном клиенте. */
(function () {
  'use strict';
  const { el } = IA;
  const L = IA.live;
  const { num, tx, elem, line, confirmAct, needAccount, monsterPicker, cap } = IA.ui;
  const DATA = window.IA3_BATTLE || { names: {}, attacks: {} };
  const IMG = 'static/images/';
  const art = (p) => L.img(IMG + p);
  const name = (s) => (IA.lang === 'ru' && DATA.names[s]) || s || '';
  const RARITY = { magic: ['Магический', 'blue'], rare: ['Редкий', 'violet'], elite: ['Элитный', 'gold'], unique: ['Уникальный', 'gold'], champion: ['Чемпион', 'gold'], boss: ['Босс', 'red'] };
  const CLASS_FX = { 2: 'archer', 3: 'mage', 5: 'druid' };
  const STRIKES = ['air', 'earth', 'fire', 'mystery', 'nature', 'poison', 'water'];
  const FAST = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const images = new Map();
  function picture(src) {
    let i = images.get(src);
    if (!i) { i = new Image(); i.src = src; images.set(src, i); }
    return i;
  }
  const img = (src, cls, fallback) => {
    const i = el('img', { src, class: cls, alt: fallback || '' });
    i.onerror = () => { i.style.visibility = 'hidden'; };
    return i;
  };
  const left = (s) => (s >= 3600 ? Math.round(s / 3600) + tx('ч', 'h') : Math.max(1, Math.round(s / 60)) + tx('м', 'm'));

  IA.registerView('battle', async (root) => {
    if (!L.hasToken()) return needAccount(root);

    /* ---------- разметка ---------- */
    const chips = el('div', { class: 'bt-chips' });
    const monName = el('b', { class: 'bt-name' });
    const hpTrail = el('i', { class: 'bt-trail' }), hpFill = el('i', { class: 'bt-fill' }), hpText = el('span', {});
    const plate = el('div', { class: 'bt-plate' }, el('div', { class: 'bt-title' }, chips, monName), el('div', { class: 'bt-hp' }, hpTrail, hpFill, hpText));
    const bg = el('div', { class: 'bt-bg' });
    const biomeBtn = el('button', { class: 'bt-chip bt-biome' });
    const dps = el('span', { class: 'bt-chip bt-dps' });
    const lootChip = el('span', { class: 'bt-chip bt-mat' });
    const monsters = el('div', { class: 'bt-mons' });
    const petBox = el('div', { class: 'bt-pet' });
    const fx = el('div', { class: 'bt-fx' });
    const hurt = el('span', { class: 'bt-hurt' });
    const cover = el('div', { class: 'bt-cover' });
    const stopBtn = el('button', { class: 'bt-chip bt-stop', text: '■ ' + tx('Стоп', 'Stop') });
    const stage = el('div', { class: 'bt-stage' }, bg,
      img(art('combat/combat-arena-plinth.webp'), 'bt-plinth'),
      monsters, petBox, fx, biomeBtn, dps, lootChip, stopBtn, hurt, cover);
    const heroFill = el('i', {}), heroText = el('b', {}), healText = el('span', { class: 'bt-heal' }), dmgText = el('span', { class: 'bt-dmg' });
    const hero = el('div', { class: 'bt-hero' }, heroFill, healText, heroText, dmgText);
    const petsRow = el('div', { class: 'bt-pets' }), boostRow = el('div', { class: 'bt-boosts' });
    const sessionRow = el('div', { class: 'bt-session' });
    const note = el('div', { class: 'small muted' });
    const pause = el('button', { class: 'btn' });
    const view = el('div', { class: 'bt' }, plate, stage, hero,
      el('div', { class: 'bt-panel' }, el('div', { class: 'bt-row' }, petsRow, boostRow), sessionRow),
      note,
      el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => dash && monsterPicker(dash) }, tx('Выбрать монстров', 'Monsters')), pause));
    root.append(view);

    /* ---------- состояние ---------- */
    let dash = null, pets = [], activePet = 0, petType = '', cur = null, pack = null, stats = null, startedAt = 0;
    let shown = [], fxKind = 'druid', interval = 1000, timer = 0, queue = Promise.resolve(), backlog = 0, loot = 0;
    let on = IA.lsGet('ia3:fight') === '1';
    let respawnSince = 0, respawnNode = null;
    const hits = []; // последние удары для DPS
    const alive = () => root.isConnected;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    /* ---------- отрисовка ---------- */
    function setHp(value, max, instant) {
      const pct = max > 0 ? Math.max(0, Math.min(100, value / max * 100)) : 0;
      hpTrail.classList.toggle('now', !!instant);
      hpFill.classList.toggle('now', !!instant);
      hpFill.style.width = hpTrail.style.width = pct + '%';
      hpText.textContent = num(Math.max(0, Math.round(value))) + '/' + num(max);
    }
    function setHero(hp, max) {
      heroFill.style.width = (max > 0 ? Math.min(100, hp / max * 100) : 0) + '%';
      heroText.textContent = num(hp) + '/' + num(max);
    }
    function members() {
      if (pack && pack.size > 1 && pack.members) return pack.members.map((m) => ({ ...m, key: pack.seq + ':' + m.slot + ':' + m.monster.id }));
      if (!cur || !cur.monster) return [];
      return [{ ...cur, slot: 0, alive: true, key: 'one:' + cur.monster.id }];
    }
    const targetSlot = () => (pack && pack.size > 1 ? (pack.picked_slot ?? pack.target_slot ?? 0) : 0);
    const node = (slot) => shown.find((s) => s.slot === slot) || shown[0];

    function renderPlate(m) {
      if (!m || !m.monster) return;
      const r = String(m.rarity || '').toLowerCase(), rar = RARITY[r];
      plate.classList.toggle('elite', !!rar && r !== 'magic');
      plate.style.setProperty('--plate', 'url("' + art('combat/combat-monster-plate-' + (rar && r !== 'magic' ? 'elite' : 'plain') + '.webp') + '")');
      const living = pack && pack.size > 1 ? pack.members.filter((x) => x.alive).length : 0;
      chips.replaceChildren(...[
        living ? el('span', { class: 'gtag', text: living + '/' + pack.size }) : null,
        rar ? el('span', { class: 'gtag ' + rar[1], text: tx(rar[0], m.rarity).toUpperCase() }) : null,
        [].concat(m.monster.weakness || []).length ? el('span', { class: 'gtag red bt-weak', text: tx('УЯЗВИМ', 'WEAK') }) : null,
        ...[].concat(m.monster.weakness || []).map((w) => el('span', { class: 'gtag el-' + w, text: elem(w) })),
      ].filter(Boolean));
      monName.textContent = name(m.monster.name);
      setHp(m.current_health, m.max_health, true);
    }
    function renderMonsters() {
      const list = members(), many = list.length > 1;
      monsters.classList.toggle('pack', many);
      const same = list.length === shown.length && list.every((m, i) => shown[i].key === m.key && !shown[i].dead);
      if (!same) {
        shown = list.map((m) => {
          const bar = el('i', {}), mark = el('span', { class: 'bt-mark', text: '▼' });
          const box = el('button', { class: 'bt-mon' + (m.alive === false ? ' gone' : ''), title: name(m.monster.name), onclick: () => aim(m.slot) },
            mark, el('span', { class: 'bt-mini' }, bar), img(L.img(m.monster.image), 'bt-monimg', name(m.monster.name)));
          return { key: m.key, slot: m.slot, box, bar, mark, dead: m.alive === false };
        });
        monsters.replaceChildren(...shown.map((s) => s.box));
      }
      list.forEach((m, i) => {
        shown[i].bar.style.width = (m.max_health > 0 ? m.current_health / m.max_health * 100 : 0) + '%';
        shown[i].box.classList.toggle('target', many && m.slot === targetSlot());
      });
      const t = list.find((m) => m.slot === targetSlot() && m.alive !== false) || list.find((m) => m.alive !== false) || list[0];
      renderPlate(t || cur);
    }
    function aim(slot) {
      if (!pack || pack.size < 2 || slot === targetSlot()) return;
      pack.picked_slot = slot; renderMonsters();
      L.post('/api/combat/tick/target', { slot, pack_seq: pack.seq }).catch((e) => IA.toast(e.message, 3500));
    }

    function renderPets() {
      const p = pets.find((x) => x.character_pet_id === activePet) || pets[0];
      const src = p ? L.img(p.costume && p.costume.image || p.image) : '';
      if (petBox.dataset.src !== src) {
        petBox.dataset.src = src;
        petBox.replaceChildren(...(p ? [img(src, 'bt-petimg', p.custom_name || p.name)] : []));
      }
      // кнопки не пересоздаются на каждом тике — иначе портреты мигают
      const ids = pets.map((x) => x.character_pet_id).join();
      if (petsRow.dataset.ids === ids) return pets.forEach((x, i) => petsRow.children[i].classList.toggle('on', x === p));
      petsRow.dataset.ids = ids;
      petsRow.replaceChildren(...pets.map((x) => el('button', { class: 'bt-petbtn' + (x === p ? ' on' : ''), onclick: () => IA.ui.modal(x.custom_name || name(x.name),
        line(tx('Стихия', 'Element'), elem(x.type)),
        line(tx('Урон', 'Damage'), x.damage ? num(x.damage.min) + ' – ' + num(x.damage.max) : '—'),
        ...(x.affixes || []).map((a) => line(IA.lang === 'ru' && IA.statName ? IA.statName(a.name) : a.display_name, '+' + a.value + (a.value_type === 'percent' ? '%' : '')))) },
        img(L.img(x.costume && x.costume.image || x.image), '', x.name))));
    }
    function renderBoosts(list) {
      const icon = { damage: 'images/icons/stats/attack.webp', defense: 'images/icons/stats/defense.webp', survival: 'images/icons/stats/healing.webp', loot: 'images/icons/stats/item-drops.webp' };
      const title = { damage: ['Урон', 'Damage'], defense: ['Защита', 'Defense'], survival: ['Выживание', 'Survival'], loot: ['Добыча', 'Loot'] };
      boostRow.replaceChildren(...(list || []).filter((b) => b.is_unlocked !== false).map((b) => {
        const s = +b.remaining_seconds || 0, t = title[b.slug] || [b.name, b.name];
        return el('button', { class: 'bt-boost ' + b.slug + (s > 0 ? '' : ' off'), onclick: () => IA.ui.modal(tx(t[0], t[1]),
          line(tx('Уровень', 'Level'), String(b.level)), line(tx('Осталось', 'Time left'), s > 0 ? left(s) : tx('не активен', 'inactive')),
          ...Object.entries(b.current_bonuses || {}).map(([k, v]) => line(IA.statName ? IA.statName(k) : cap(k), '+' + v + '%'))) },
          el('i', {}, IA.gicon(icon[b.slug], 'gicon')), s > 0 ? left(s) : '—');
      }));
    }
    function renderSession() {
      if (!stats) return;
      const sec = startedAt ? Date.now() / 1000 - startedAt : 0;
      const span = sec >= 86400 ? Math.floor(sec / 86400) + tx('д ', 'd ') + Math.floor(sec % 86400 / 3600) + tx('ч', 'h') : sec >= 3600 ? Math.floor(sec / 3600) + tx('ч ', 'h ') + Math.floor(sec % 3600 / 60) + tx('м', 'm') : Math.floor(sec / 60) + tx('м', 'm');
      const rate = (v) => (sec > 60 ? num(Math.round((+v || 0) / sec * 3600)) : '—');
      sessionRow.replaceChildren(
        el('span', {}, el('b', { text: sec ? span : '—' }), tx(' сессия', ' session')),
        el('span', {}, el('b', { text: rate(stats.total_exp_earned) }), tx(' опыт/ч', ' XP/h')),
        el('span', {}, el('b', { text: rate(stats.total_gold_earned) }), tx(' золото/ч', ' gold/h')),
        el('button', { class: 'bt-chip', onclick: showSession, text: '⌃ ' + tx('Все', 'All') }));
    }
    function showSession() {
      const s = stats || {};
      const rows = [['total_monsters_killed', 'Убито монстров', 'Kills'], ['total_exp_earned', 'Опыт', 'XP'], ['total_gold_earned', 'Золото', 'Gold'], ['total_rubies', 'Рубины', 'Rubies'],
        ['total_eggs', 'Яйца', 'Eggs'], ['total_items_dropped', 'Предметы', 'Items'], ['total_materials_dropped', 'Материалы', 'Materials'], ['total_runes_dropped', 'Руны', 'Runes'],
        ['total_rune_dust', 'Рунная пыль', 'Rune dust'], ['total_hp_recovered', 'Восстановлено здоровья', 'HP recovered'], ['total_deaths', 'Смертей', 'Deaths'], ['total_monster_levels_gained', 'Уровней монстров', 'Monster levels']];
      IA.ui.modal(tx('Сессия боя', 'Session'), ...rows.map(([k, ru, en]) => line(tx(ru, en), num(s[k] || 0))),
        el('button', { class: 'btn wide', onclick: () => confirmAct(tx('Сброс статистики', 'Reset stats'), tx('Обнулить статистику сессии?', 'Reset session statistics?'),
          '/api/combat/tick/reset-session-stats', null, () => IA.activate('battle')) }, tx('Сбросить статистику', 'Reset stats')));
    }

    /* ---------- эффекты ---------- */
    // позиция элемента в координатах арены
    function point(node, dy) {
      const s = stage.getBoundingClientRect(), r = (node || monsters).getBoundingClientRect();
      return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height * (dy ?? 0.55) };
    }
    // покадровая анимация из листа спрайтов игры
    function flip(sheet, at, size, ms, frames, draw) {
      const image = picture(sheet), c = el('canvas', { width: 640, height: 640 });
      c.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + (at.x - size / 2) + 'px;top:' + (at.y - size / 2) + 'px';
      fx.append(c);
      const g = c.getContext('2d');
      let start = 0;
      const step = (now) => {
        if (!start) start = now;
        const i = Math.floor((now - start) / ms * frames);
        if (i >= frames || !alive()) return c.remove();
        g.clearRect(0, 0, 640, 640);
        if (image.complete && image.naturalWidth) draw(g, image, i);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    function classHit(at) {
      const a = DATA.attacks[fxKind];
      const size = stage.clientWidth * 0.55;
      if (!a) { const s = el('span', { class: 'bt-slash' }); s.style.left = at.x + 'px'; s.style.top = at.y + 'px'; fx.append(s); setTimeout(() => s.remove(), 420); return; }
      flip(art('combat/' + a.sheet + '.webp'), at, size, a.ms, a.f.length / 6, (g, image, i) => {
        const [x, y, w, h, ox, oy] = a.f.slice(i * 6, i * 6 + 6);
        g.drawImage(image, x, y, w, h, ox * 2, oy * 2, w * 2, h * 2);
      });
    }
    function petHit(at, type) {
      const t = STRIKES.includes(type) ? type : 'earth';
      flip(art('combat/pet-strike-' + t + '.webp'), at, stage.clientWidth * 0.38, 420, 12, (g, image, i) => {
        g.drawImage(image, (i % 4) * 320, Math.floor(i / 4) * 320, 320, 320, 0, 0, 640, 640);
      });
    }
    function float(cls, at, text, life) {
      const n = el('div', { class: 'bt-float ' + cls }, text);
      n.style.left = at.x + 'px'; n.style.top = at.y + 'px';
      fx.append(n);
      setTimeout(() => n.remove(), life || 1100);
    }
    function sparks(at) {
      for (let i = 0; i < 8; i++) {
        const s = el('span', { class: 'bt-spark' });
        const a = Math.PI * 2 * i / 8;
        s.style.cssText = 'left:' + at.x + 'px;top:' + at.y + 'px;--dx:' + Math.cos(a) * 70 + 'px;--dy:' + Math.sin(a) * 45 + 'px';
        fx.append(s);
        setTimeout(() => s.remove(), 700);
      }
    }
    const restart = (n, cls) => { if (!n) return; n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); };

    // один удар сервера, разложенный по времени
    async function strike(a, final) {
      const slot = targetSlot(), target = node(slot);
      const at = point(target && target.box, 0.6);
      const m = members().find((x) => x.slot === slot) || cur;
      const quick = backlog > 1 || FAST();
      if (!quick) { classHit(at); restart(petBox, 'lunge'); await sleep(110); }

      const tags = [];
      if (a.is_crit) tags.push(tx('КРИТ!', 'CRIT!'));
      if (a.is_titanic_blow) tags.push(tx('ТИТАНИЧЕСКИЙ!', 'TITANIC!'));
      if (a.is_perfect_shot) tags.push(tx('ИДЕАЛЬНО!', 'PERFECT!'));
      if (a.is_magic_blast) tags.push(tx('МАГ. ВЗРЫВ', 'MAGIC BLAST'));
      if (a.is_alpha_strike) tags.push(tx('ИНСТИНКТ!', 'INSTINCT!'));
      if (a.is_shadow_echo) tags.push(tx('ЭХО ', 'ECHO ') + num(a.shadow_echo_damage));
      if (a.hit_count > 1) tags.push('×' + a.hit_count + tx(' УДАРОВ', ' HITS'));
      const mult = a.damage_multiplier > 1 ? el('small', { text: ' x' + a.damage_multiplier }) : null;
      const where = { x: Math.max(80, Math.min(stage.clientWidth - 80, at.x + (shown.length > 1 ? (slot ? -20 : 90) : 0))), y: Math.max(70, at.y - stage.clientWidth * 0.2) };
      float('dmg', where, [
        el('b', {}, num(a.character_damage || a.damage_dealt || 0), mult),
        a.pet_damage ? el('span', { text: num(a.pet_damage) + (a.pet_double_strike ? ' x2' : '') }) : null,
        tags.length ? el('em', { text: tags.join(' · ') }) : null,
      ]);
      if (a.pet_damage) petHit({ x: at.x - 10, y: at.y + 14 }, petType);
      restart(target && target.box, 'hit');
      if (m && m.max_health) {
        const hp = a.monster_killed ? 0 : (a.monster_hp ?? m.current_health);
        setHp(hp, m.max_health);
        if (target) target.bar.style.width = hp / m.max_health * 100 + '%';
        m.current_health = hp;
      }
      if (a.monster_damage > 0 && !a.was_dodged) {
        float('in', { x: 46, y: stage.clientHeight - 26 }, '●● −' + num(a.monster_damage), 900);
        dmgText.textContent = '−' + num(a.monster_damage); restart(dmgText, 'blink'); restart(hero, 'hurt');
      }
      if (a.was_dodged || a.was_blocked) float('note', { x: stage.clientWidth / 2, y: stage.clientHeight - 30 }, a.was_dodged ? tx('УКЛОНЕНИЕ', 'DODGE') : tx('БЛОК', 'BLOCK'), 900);
      const heal = (a.life_on_hit_recovery || 0) + ((a.rewards && a.rewards.hp_recovered) || 0);
      if (heal > 0) { healText.textContent = '+' + num(heal); restart(healText, 'blink'); }

      if (a.monster_killed) {
        const w = a.rewards || {};
        // Шапка/ресурсы — из наград этого тика, как в официальном клиенте:
        // золото дельтой, рубины/яйца абсолютом, ML-прогресс из killProgress.
        try {
          if (w.goldStr != null || w.gold != null || w.rubyAmount != null || w.petEggsAmount != null || w.killProgress) {
            IA.setJSON('ia3:hero', L.applyRewards(IA.getJSON('ia3:hero', {}), w));
            IA.updateHero();
          }
        } catch {}
        if (!quick) await sleep(260);
        if (target) { target.dead = true; restart(target.box, 'dead'); sparks(at); }
        const low = { x: stage.clientWidth / 2, y: stage.clientHeight - 62 };
        const parts = [];
        if (w.gold) parts.push([IA.gicon('images/coin.png', 'gicon'), ' +' + num(w.gold)]);
        if (w.rubies) parts.push([IA.gicon('images/ruby.png', 'gicon'), ' +' + w.rubies]);
        if (w.eggs) parts.push([IA.gicon('images/pet_egg.webp', 'gicon'), ' +' + w.eggs]);
        if (w.runeDustGained) parts.push([IA.gicon('images/icons/stats/rune-drops.webp', 'gicon'), ' +' + num(w.runeDustGained)]);
        if (parts.length) {
          const drops = [];
          parts.forEach((pair, i) => { if (i) drops.push('  '); drops.push(...pair); });
          float('loot', low, drops, 1200);
        }
        (w.materialsDropped || []).forEach((d, i) => {
          loot += d.quantity || 1;
          lootChip.replaceChildren(img(art('items/materials/' + d.icon), '', d.name), '+' + num(loot));
          float('loot', { x: low.x, y: low.y - 24 - i * 22 }, [img(art('items/materials/' + d.icon), '', d.name), '+' + d.quantity], 1300);
        });
        if (w.itemDropped || w.runeDropped || (w.gemsDropped || []).length) float('loot', { x: low.x, y: low.y - 46 }, [IA.gicon('images/icons/achievements/star.webp', 'gicon'), ' ' + tx('Добыча!', 'Loot!')], 1400);
        if (!quick) await sleep(280);
      }
      if (a.new_active_pet_id) { activePet = a.new_active_pet_id; petType = a.new_active_pet_type || (pets.find((x) => x.character_pet_id === activePet) || {}).type || petType; renderPets(); }
      if (final) apply(final);
      else if (!quick) await sleep(150);
    }

    function apply(r) {
      cur = r.current_monster || cur;
      pack = r.pack || null;
      if (r.active_pet_id) activePet = r.active_pet_id;
      if (r.active_pet_type) petType = r.active_pet_type;
      renderMonsters();
      renderPets();
      setHero(r.character_hp, r.max_health);
    }

    /* ---------- цикл боя ---------- */
    function label() {
      stopBtn.hidden = !on;
      cover.hidden = on;
      cover.replaceChildren(el('button', { class: 'btn primary', onclick: () => toggle(true) }, '▶ ' + tx('Вести бой здесь', 'Fight here')));
      note.textContent = on ? tx('Бой идёт вживую, пока открыт этот экран.', 'Live combat while this screen is open.')
        : tx('Приложение будет вести бой так же, как клиент игры. Не держите одновременно открытой саму игру.', 'The app runs combat like the game client. Do not keep the game open at the same time.');
    }
    function toggle(v) { on = v; IA.lsSet('ia3:fight', on ? '1' : '0'); label(); tick(); }
    stopBtn.onclick = () => toggle(false);

    let busy = false;
    async function tick() {
      clearTimeout(timer);
      if (!on || !alive() || busy) return;
      if (document.hidden) { timer = setTimeout(tick, 1500); return; }
      busy = true;
      let wait = 2000;
      try {
        const r = await L.get('/api/combat/tick?packs=1', 0);
        if (!alive() || !on) return;
        stats = r.session_stats || stats;
        interval = (r.timing && +r.timing.attack_interval_ms) || interval;
        // Как официальный клиент: следующий тик — ровно по серверному timing
        // (ms_until_next_attack / attack_interval_ms), без собственных клампов.
        wait = L.nextTickWait(r.timing, interval);
        const list = (r.attacks || []).slice(-3);
        if (r.respawning) {
          // Короткий респаун между убийствами — не мигаем серой плашкой:
          // показываем крышку только если респаун затянулся дольше ~1,2 с,
          // а текст отсчёта обновляем на месте, без пересоздания DOM.
          if (!respawnSince) respawnSince = Date.now();
          if (Date.now() - respawnSince > 1200) {
            cover.hidden = false;
            const txt = tx('Возрождение… ', 'Respawning… ') + Math.ceil((r.respawn_remaining_ms || 0) / 1000);
            if (!respawnNode || !cover.contains(respawnNode)) { respawnNode = el('b', { text: txt }); cover.replaceChildren(respawnNode); }
            else respawnNode.textContent = txt;
          } else cover.hidden = true;
          wait = Math.min(wait, 1000);
        } else { respawnSince = 0; respawnNode = null; cover.hidden = true; }
        for (const a of list) hits.push(a.damage_dealt || 0);
        hits.splice(0, hits.length - 12);
        if (hits.length) dps.textContent = num(Math.round(hits.reduce((s, v) => s + v, 0) / hits.length / interval * 1000));
        renderSession();
        // Ресурсы шапки — из наград тика (как в игре), dashboard в бою не перечитываем.
        if (!list.length) queue = queue.then(() => apply(r));
        else list.forEach((a, i) => {
          backlog++;
          queue = queue.then(() => alive() && strike(a, i === list.length - 1 ? r : null)).catch(console.error).then(() => { backlog--; });
        });
      } catch (e) {
        note.textContent = e.message;
        wait = /429/.test(e.message) ? 30000 : 8000;
      } finally {
        busy = false;
        clearTimeout(timer);
        if (on && alive()) timer = setTimeout(tick, wait);
      }
    }
    pause.onclick = () => dash && confirmAct(tx('Прогресс уровней', 'Level progress'),
      dash.autoProgressEnabled ? tx('Приостановить рост уровня монстров?', 'Pause monster level progress?') : tx('Возобновить рост уровня монстров?', 'Resume monster level progress?'),
      '/api/progression/toggle-pause', null, () => IA.activate('battle'));
    biomeBtn.onclick = () => dash && monsterPicker(dash);

    label();
    try {
      dash = await L.dashboard(0);
      fxKind = CLASS_FX[dash.characterClassId] || 'slash';
      const biome = (dash.currentBiome && dash.currentBiome.name) || '';
      biomeBtn.textContent = (name(biome) || tx('Биом', 'Biome')) + ' ›';
      if (biome) bg.style.backgroundImage = 'url("' + art('biomes/' + biome.toLowerCase().replace(/^the /, '').replace(/[^a-z]+/g, '_') + '.webp') + '")';
      pause.textContent = dash.autoProgressEnabled ? '⏸ ' + tx('Пауза ML', 'Pause ML') : '▶ ' + tx('Рост ML', 'Resume ML');
      const [st, pd, tb] = await Promise.all([
        L.get('/api/combat/tick/status?packs=1', 0).catch(() => ({})),
        L.get('/api/pets').catch(() => ({})),
        L.get('/api/time-boosts').catch(() => ({})),
      ]);
      pets = (pd.characterPets || dash.characterPets || []).filter((p) => p.is_equipped);
      startedAt = +st.started_at || 0;
      stats = stats || st.session_stats;
      renderBoosts(tb.boosts);
      renderSession();
      if (!cur) {
        cur = st.current_monster || dash.currentMonsterInstance;
        pack = st.pack || null;
        activePet = st.active_pet_id || activePet;
        renderMonsters();
        setHero(dash.currentHealth, dash.maxHealth);
      }
      renderPets();
    } catch (e) { note.textContent = e.message; }
    tick();
  });
})();
