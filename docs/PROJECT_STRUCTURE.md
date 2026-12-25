# Структура проекта `GiftFactory` (Фабрика подарков Фотона)

> Чистый **Web-First** проект на Node.js + WebSocket + 2.5D Canvas (~41 МБ вместе с релизным архивом и сохранёнными исходниками).

---

## Дерево проекта

```text
GiftFactory/
├─ Start_GiftFactory.bat       # Главный лаунчер: запускает сервер, печатает IP и открывает /admin + /capsule
├─ Play_GiftFactory.bat        # Авто-лаунчер для ноутбуков детей (UDP 41234 автопоиск сервера, полный экран)
├─ Build_Release.bat           # Сборка чистого архива GiftFactory_Release.zip вручную (чистый ASCII, безопасен для кодировки)
├─ ИНСТРУКЦИЯ_ЗАПУСКА.txt      # Пошаговая инструкция для преподавателя
├─ README.md                   # Краткое описание проекта и команды запуска/тестов
├─ PROJECT_STRUCTURE.md        # Этот файл — карта всех папок и модулей
├─ AGENTS.md                   # Инструкции для AI-агентов
│
├─ WebServer/                  # Вся рабочая игра и локальный сервер (порт 8080)
│  ├─ server.js                # Точка входа HTTP + WebSocket сервера
│  ├─ package.json             # Конфиг Node.js (единственная зависимость — ws)
│  ├─ banner.js                # Консольный баннер со ссылками при старте
│  ├─ get_ip.js                # Автоопределение локального LAN IPv4
│  ├─ test_unit.js             # Юнит-тесты игровой логики сервера
│  ├─ test_sim15.js            # Стресс-тест на 15 одновременных ноутбуков
│  ├─ data/
│  │  └─ daily_stats.json      # Накопительный счётчик подарков за день
│  ├─ lib/                     # Модули сервера
│  │  ├─ config.js             # Константы и возрастные пресеты (junior / middle / senior)
│  │  ├─ room.js               # Состояние смены, очередь подарков, Штурм Вируса, номинации
│  │  ├─ static.js             # Безопасная раздача статики и маршрутов (/, /capsule, /entrance, /admin)
│  │  ├─ stats.js              # Чтение/запись daily_stats.json
│  │  └─ validation.js         # Валидация входящих WebSocket-сообщений
│  ├─ node_modules/ws/         # Локально установленный пакет ws (работает без интернета)
│  └─ public/                  # 4 веб-экрана системы
│     ├─ index.html            # 1. Игра на ноутбуках детей (/)
│     ├─ capsule.html          # 2. Главный экран класса — Энерго-колба (/capsule)
│     ├─ entrance.html         # 3. Доп. экран на входе — таймер до НГ + номинации (/entrance)
│     ├─ admin.html            # 4. Пульт преподавателя для ПК и телефона (/admin)
│     ├─ js/
│     │  ├─ laptop/            # 10 ES-модулей игры на ноутбуках (config, assets, state, gift_render, conveyor, minigames, renderer, ui, net, main)
│     │  ├─ capsule/           # 7 ES-модулей Энерго-колбы (config, assets, audio, physics, renderer, net, main)
│     │  ├─ shared/            # Единый каталог цветов, паттернов и санитайзеров (catalog.js)
│     │  ├─ entrance.js        # Логика экрана на входе (перспектива Фотона в киоске, счётчик, таймер)
│     │  ├─ admin.js           # Логика пульта преподавателя
│     │  └─ audio.js           # Синтезатор WebAudio-звуков (без внешних mp3)
│     ├─ css/
│     │  ├─ workshop.css       # Стили игры на ноутбуках
│     │  ├─ capsule.css        # Стили главного экрана
│     │  ├─ entrance.css       # Стили экрана на входе
│     │  ├─ admin.css          # Стили пульта преподавателя
│     │  └─ styles.css         # Базовые стили
│     └─ assets/               # Все игровые 2K-фоны, спрайты, паттерны и 3D-иконки
│        ├─ bg/                # bg_workshop.jpg, bg_capsule.jpg, bg_entrance.jpg
│        ├─ foton/             # 4 PNG Фотона (idle, point, wave, fly)
│        ├─ virus/             # 4 PNG Вируса (idle, laugh, zap, shock)
│        ├─ patterns/          # 10 бесшовных паттернов обёртки (pattern_01..10)
│        └─ icons/             # 15 глянцевых 3D PNG-иконок (коробки, банты, топперы, награды, глитч-куб, шредер)
│
└─ RawAssets/                  # Сохранённые исходники (не требуются для запуска игры)
   ├─ Movies/                  # 5 оригинальных .mp4 роликов Фотона и Вируса из Flow (~11 МБ)
   ├─ Textures/Patterns/       # Оригиналы 10 бесшовных паттернов (T_Pattern_01..10)
   ├─ UI_Concepts/             # Утверждённые PNG-референсы интерфейса
   ├─ Foton_Master_Frame.png   # Оригинальный рендер Фотона
   └─ Virus_Fixed_White.jpg    # Оригинальный рендер Вируса до вырезки фона
```

---

## Быстрые команды

| Задача | Команда |
|---|---|
| Запустить сервер + открыть `/admin` и `/capsule` | `Start_GiftFactory.bat` |
| Собрать релизный архив `GiftFactory_Release.zip` | `Build_Release.bat` |
| Запустить сервер вручную | `node WebServer\server.js` |
| Юнит-тесты сервера | `node WebServer\test_unit.js` |
| Симуляция 15 ноутбуков | `node WebServer\test_sim15.js` |
