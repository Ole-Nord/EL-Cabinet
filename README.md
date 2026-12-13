# Panel Designer — конструктор бытовых электрощитов

PWA для проектирования бытовых электрощитов: однолинейная схема → компоновка на DIN-рейке → план точек нагрузки → спецификация. ТЗ и правила работы — в [CLAUDE.md](CLAUDE.md).

**Приложение:** https://ole-nord.github.io/EL-Cabinet/

> Проверки в программе — подсказки, а не расчёт по LVS HD 60364.

## Статус

Этап 1: каркас PWA, языки ru/en/lv, модель данных, локальное хранение (IndexedDB), создание проектов с номером `ГГГГ-NNN`, деплой на GitHub Pages.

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
- `src/i18n/` — словари ru / en / lv
- `src/ui/` — компоненты интерфейса
- `docs/` — DECISIONS, UNVERIFIED, BACKLOG

## Настройка Google Cloud

Понадобится на этапе 2, инструкция появится здесь.
