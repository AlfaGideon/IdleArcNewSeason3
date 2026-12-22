# IdleArc Season 3 · Советник (web + APK)

Неофициальное приложение-помощник по **IdleArc Season 3** (запуск 2026-12-18): советы по сборкам классов, интерфейс в стиле самой игры, интерактивные планировщики «Навыки класса» и «Карта звёзд», подсказки по экипировке/гемам/тринкетам, калькулятор Кузницы и чек-лист прогресса. **RU/EN интерфейс**, работает офлайн, данные обновляются онлайн.

## Что внутри

| Раздел | Что делает | Источник данных |
|---|---|---|
| **Советы** | Стратегия класса: официальные сборки, порядок глав КЗ, приоритеты навыков, что надеть, стойка, ML-чек-лист | `/api/config/game` (constellations.recommended_builds, goal_*, guide.locks) |
| **Навыки** | Полный интерактивный планировщик дерева навыков (правила, гейты, ульты, лимиты, ссылка-сборка) | данные планировщика `/planners/class-skills` |
| **Карта звёзд** | Полный интерактивный планировщик 80 глав: звёзды, маяки (×2), силы пересечений, авто-маршрут, ссылка-сборка | данные планировщика `/planners/star-map` |
| **Экипировка** | Что надевать по классу/ML/цели, аффиксы, дроп-бонусы, гемы, тринкеты, питомцы | `/api/config/game` |
| **Кузница** | Стоимость уровней/тиров/Awaken 1–30/Eternal, шансы провала, fill/transmute/salvage | `/api/config/game` |
| **Прогресс** | ML-гейты, чек-лист глав гида, биомы для фарма материалов, подземелья | `/api/config/game` |
| **Данные** | Обновление конфига с сервера игры, подключение своего аккаунта (Bearer-токен), OTA APK | официальный API |

**Источники — только официальные**: `idlearc.com/api/config/game`, `idlearc.com/planners/*`, официальные патч-ноты Season 3. Фанатские вики не используются. Подключение аккаунта читает только ваши данные через официальный API — без автоматизации (правила игры §3–4).

## Репозиторий

```
www/                     веб-приложение (PWA, без зависимостей, ES-классические скрипты)
  index.html, styles.css, core.js, view-*.js
  data/*.json            прореженные данные (собираются из снапшота)
  sw.js, manifest.webmanifest, icon.svg
android/                 WebView-обёртка для APK
  src/…/MainActivity.java, AndroidManifest.xml, res/, keystore.jks
official-cache/          официальные снапшоты (обновляет CI)
  config-game.json, config.headers, starmap-planner.json, classes-planner.json
tools/build-data.mjs     сборка www/data из снапшота
.github/workflows/
  data-refresh.yml       ежедневный официальный снапшот → commit
  pages.yml              деплой www/ на GitHub Pages
  apk-release.yml        сборка APK по тегу v* → GitHub Release + OTA-манифест
```

## CI/CD

- **Данные**: `data-refresh` ежедневно (04:17 UTC) тянет `/api/config/game` и инлайн-данные планировщиков, собирает `www/data`, коммитит (без `[skip ci]` — Pages перезаливается). Вручную: Actions → data-refresh → Run.
- **Сайт**: `pages` при изменении `www/**` деплоит на GitHub Pages. Если Pages выключен в репозитории — включите: **Settings → Pages → Source: GitHub Actions** (workflow тоже пробует включить его сам через `configure-pages: enablement: true`).
- **APK**: `git tag v1.0.0 && git push origin v1.0.0` → сборка (aapt2 + ecj + d8 + apksigner, тулчейн ставится из npm/PyPI) → **GitHub Release** с `IdleArc-S3-<версия>.apk` и `ota-manifest.json`.
- **OTA**: APK при запуске проверяет `https://github.com/AlfaGideon/IdleArcNewSeason3/releases/latest/download/ota-manifest.json` и предлагает обновление, если `versionCode` новее.

### Подпись APK

По умолчанию подписывается ключом `android/keystore.jks` (пароль `idlearc-s3`, alias `advisor`) — он лежит в репозитории, чтобы CI-сборки и OTA-обновления были возможны без настройки. **Это допустимо для личного инструмента; для публичного распространения сгенерируйте свой ключ** и положите его в секреты репозитория:

```bash
gh secret set APK_KEYSTORE_B64 -b "$(base64 -w0 my.jks)"
gh secret set APK_KEYSTORE_PASS
```

Workflow подхватит секреты автоматически (рекомендуется: ключ вне репозитория).

## Известные официальные API игры

Приложение использует эндпоинты только по их прямому назначению (чтение конфига и чтение **ваших** данных с вашим токеном):

| Эндпоинт | Назначение | Как используется |
|---|---|---|
| `GET /api/config/game` | Полный игровой конфиг (версия, классы, предметы, КЗ…) | снапшот в CI + кнопка «Обновить» (лимит 5/мин) |
| `POST /api/login` | `{email,password,device_name}` → `token` | форма входа в разделе «Данные» |
| `GET /api/dashboard` | Живые статы персонажа | синхронизация аккаунта |
| `GET /api/inventory?page=N` | Инвентарь (постранично) | синхронизация аккаунта |
| `GET /api/gems` | Камни/сокеты | синхронизация аккаунта |
| `GET /api/dungeon` | Данжи/боссы | синхронизация аккаунта |
| `GET /api/guild` | Гильдия | синхронизация аккаунта |
| `GET /api/constellations` | Состояние Карты звёзд аккаунта | синхронизация аккаунта |
| `GET /api/realm/status` | Статус персонажей (сезонный/постоянный, слоты) | ростер в разделе «Данные» |
| `GET /api/profile` | Профиль аккаунта | резервный источник ростера |
| `POST /api/realm/switch` | `{character_id}` — переключение активного персонажа | кнопка «Переключить» (ваш аккаунт, read-write по вашему действию) |
| `GET /planners/*` (HTML) | Официальные планировщики с инлайн-данными | data-refresh в CI |

Токен хранится только в localStorage/PWA или WebView вашего устройства. Эндпоинты записи (например, `equip-item`, `combat/tick`) в приложении **не используются** — никакой автоматизации.

## Локальная разработка

```bash
node tools/build-data.mjs          # пересобрать www/data из official-cache
cd www && python3 -m http.server 8080   # http://localhost:8080
```

Сборка APK локально (нужны Node + Python 3 + unzip):

```bash
npm pack @drxiaozhi/minapk aaptjs3 && pip download jdk4py --no-deps
# шаги — в .github/workflows/apk-release.yml (Build APK)
```

## Дисклеймер

Неофициальный фанатский инструмент. IdleArc — товарный знак Mikhael Studio. Данные принадлежат игре и предоставляются через её официальный API.
