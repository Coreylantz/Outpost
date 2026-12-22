# Job Hunter

Find jobs that fit, track your applications and know when to follow up.

## Setup

You’ll need Git, Node.js 26, pnpm 12.26.0 and Docker Compose with `--wait` support. Docker runs PostgreSQL 17.

Start Docker, then run these commands.

```sh
git clone https://github.com/Coreylantz/Outpost.git
cd Outpost
pnpm install --frozen-lockfile
cp -n .env.example .env
docker compose up -d --wait
pnpm db:migrate
pnpm dev:api
```

In a second terminal, run `pnpm dev:web` from the same directory. Open [Job Hunter](http://127.0.0.1:5173).

[Development](docs/development.md) · [Privacy](docs/integrations.md) · [Discovery and API](docs/discovery.md) · [MIT license](LICENSE)
