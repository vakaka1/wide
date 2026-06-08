![WIDE logo](docs/readme-logo.svg)

## О проекте

WIDE (Web IDE) - это браузерная среда разработки с редактором кода, терминалом, управлением проектами и командным доступом. Проект состоит из React-фронтенда и Express-бэкенда, использует Socket.IO для realtime-возможностей, Monaco Editor для редактирования кода, xterm для терминала и Prisma + SQLite для хранения данных.

Основные части проекта:

- `client/` - фронтенд на React и Vite.
- `server/` - API-сервер на Express, Socket.IO, Prisma schema и раздача production-сборки.

## Возможности

- Редактор кода на базе Monaco Editor.
- Встроенный терминал через Socket.IO.
- Создание и управление проектами.
- Пользователи, группы, роли и права доступа.
- Первичная инициализация компании и администратора.
- Хранение данных в SQLite через Prisma.
- Поддержка локальных рабочих директорий и Docker-контейнеров для проектов.
- Production-сборка фронтенда раздается бэкендом из `server/public`.

## Требования

Для ручной установки нужны:

- Node.js 20 или новее.
- npm.
- Docker, если нужны проекты в контейнерах.
- nginx, если приложение будет закрываться reverse proxy.

При установке через `install.sh` эти зависимости ставятся автоматически на Debian/Ubuntu сервере.

## Локальный запуск

Установите зависимости:

```bash
cd server
npm install

cd ../client
npm install
```

Создайте конфигурацию окружения для сервера:

```bash
cd ../server
cp .env.example .env
```

По умолчанию локальная база указывается так:

```env
DATABASE_URL="file:../data/wide.db"
```

Подготовьте Prisma и SQLite-базу:

```bash
mkdir -p data
npx prisma generate
npx prisma db push
```

Запустите бэкенд:

```bash
npm run dev
```

В другом терминале запустите фронтенд:

```bash
cd client
npm run dev
```

Откройте `http://localhost:5173`. При первом запуске приложение предложит создать компанию и администратора.

## Production-сборка

Соберите фронтенд в `server/public`:

```bash
cd client
npm run build
```

Запустите сервер:

```bash
cd ../server
npm start
```

Сервер слушает порт из `PORT` в `server/.env`, либо `3001` по умолчанию. В production он обслуживает и API, и собранный React-интерфейс.

## Деплой

Автономная установка на Debian/Ubuntu сервере:

```bash
curl -fsSL https://raw.githubusercontent.com/vakaka1/wide/main/install.sh | bash
```

Или через `wget`:

```bash
wget -qO- https://raw.githubusercontent.com/vakaka1/wide/main/install.sh | bash
```

Также можно установить из уже склонированного репозитория:

```bash
git clone https://github.com/vakaka1/wide.git wide
cd wide
./install.sh
```

Во время установки скрипт задаст вопросы:

- в какую папку на сервере установить WIDE, по умолчанию `/opt/wide`;
- как открыть приложение: через домен, через `IP:PORT` или только на `localhost`;
- какой домен использовать, если выбран режим домена.

Скрипт установит системные зависимости и подготовит приложение полностью:

- nginx;
- Docker;
- Node.js 20;
- pm2;
- backend/frontend npm dependencies;
- `server/.env`;
- SQLite-базу через Prisma;
- production-сборку frontend в `server/public`;
- запуск WIDE через pm2;
- nginx proxy, если выбран режим домена.

Режимы доступа в установщике:

- `domain` - вы вводите домен, nginx проксирует запросы на WIDE.
- `public` - приложение доступно наружу по `IP:PORT`.
- `localhost` - приложение слушает только `127.0.0.1:PORT`.

Пример интерактивного запуска:

```bash
Папка проекта на сервере [/opt/wide]:

Режим доступа:
  1) domain    - домен через nginx на 80 порту
  2) public    - IP + PORT наружу без nginx proxy
  3) localhost - только 127.0.0.1:3001
Выберите режим [domain]:
Домен [wide.example.com]:
```

Если запускать скрипт вне папки проекта, он сам клонирует репозиторий из `https://github.com/vakaka1/wide.git`.

Ручной деплой:

```bash
git clone https://github.com/vakaka1/wide.git wide
cd wide

cd server
npm ci
cp .env.example .env
mkdir -p data projects user-data
npx prisma generate
npx prisma db push

cd ../client
npm ci
npm run build

cd ../server
npm start
```

Перед публикацией приложения задайте надежный `JWT_SECRET` в `server/.env`:

```env
DATABASE_URL="file:../data/wide.db"
JWT_SECRET="replace-with-a-long-random-secret"
HOST=0.0.0.0
PORT=3001
```

Для nginx можно использовать `nginx/wide.loc.conf` как основу. Главное - проксировать запросы на бэкенд:

```nginx
proxy_pass http://127.0.0.1:3001;
```

Также нужно сохранить websocket upgrade headers, как в примере конфига.

Для постоянного запуска используйте process manager, например `systemd`, `pm2` или контейнерный runtime.

## Что не коммитить

Локальные и генерируемые файлы уже добавлены в `.gitignore`:

- `node_modules/`
- `.wide/`
- `server/.env`
- `server/data/`
- `server/projects/`
- `server/user-data/`
- `server/public/`

Эти директории нужны для локальной работы или появляются при сборке и запуске, но не должны попадать в GitHub.
