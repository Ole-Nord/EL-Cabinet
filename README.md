# Panel Designer — конструктор бытовых электрощитов

PWA для проектирования бытовых электрощитов: однолинейная схема → компоновка на DIN-рейке → план точек нагрузки → спецификация. ТЗ и правила работы — в [CLAUDE.md](CLAUDE.md).

**Приложение:** https://ole-nord.github.io/EL-Cabinet/

> Проверки в программе — подсказки, а не расчёт по LVS HD 60364.

## Статус

- Этап 1: каркас PWA, языки ru/en/lv, модель данных, локальное хранение (IndexedDB), проекты с номером `ГГГГ-NNN`, деплой на GitHub Pages.
- Этап 2: вход через Google, хранение на Google Диске, синхронизация между устройствами, выбор версии при конфликте.

## Установка на Android

1. Открыть https://ole-nord.github.io/EL-Cabinet/ в Chrome.
2. Кнопка «Установить приложение» в самом приложении, или меню Chrome ⋮ → «Добавить на главный экран» / «Установить приложение».

## Разработка

```bash
npm ci
npm run dev      # http://localhost:5173/EL-Cabinet/
npm test         # Vitest
npm run build    # проверка типов + сборка в dist/
```

Иконки PWA пересобираются из `public/favicon.svg`: `node scripts/make-icons.mjs` (нужен Playwright).

Деплой: GitHub Actions (`.github/workflows/deploy.yml`) публикует `main` на GitHub Pages.

## Структура

- `src/model/` — типы данных (B3) и миграции `schemaVersion`
- `src/storage/` — `StorageAdapter` и реализация `local` (IndexedDB)
- `src/registry/` — реестр проектов и выдача номеров
- `src/drive/` — вход Google (GIS) и клиент Drive API
- `src/sync/` — синхронизация устройства с Диском
- `src/i18n/` — словари ru / en / lv
- `src/ui/` — компоненты интерфейса
- `docs/` — DECISIONS, UNVERIFIED, BACKLOG

## Настройка Google Cloud (разово, для Google Диска)

Всё делается на сайте https://console.cloud.google.com под своим Google-аккаунтом.

1. **Проект:** https://console.cloud.google.com/projectcreate → Project name `PanelDesigner` → **Create**. Проверить, что он выбран вверху страницы.
2. **Drive API:** https://console.cloud.google.com/apis/library/drive.googleapis.com → **Enable**.
3. **Экран согласия:** https://console.cloud.google.com/auth/overview → **Get started**: App name `Panel Designer`, support email — свой; Audience — **External**; контактный email; согласие → **Create**.
4. **Тестовый пользователь:** https://console.cloud.google.com/auth/audience → статус оставить **Testing** → Test users → **Add users** → свой email → **Save**.
5. **Client ID:** https://console.cloud.google.com/auth/clients/create → Application type **Web application**; Authorized JavaScript origins: `https://ole-nord.github.io` и `http://localhost:5173` (без пути и без `/` в конце) → **Create**.
6. Скопировать Client ID (`….apps.googleusercontent.com`) в `src/config.ts`. Client secret не нужен.

Режим Testing — нормальный рабочий режим для одного пользователя, публиковать приложение в Google не нужно.

Приложение получает доступ только к файлам, которые создало само (`drive.file`), в папке `/PanelDesigner/` на Диске:

- `index.json` — реестр проектов и счётчики номеров;
- `projects/<номер>.json` — проекты;
- `catalog/`, `assets/` — каталог и файлы (со следующих этапов).

Для локальной разработки с Диском: `VITE_GOOGLE_CLIENT_ID=… npm run dev`.
