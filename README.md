# Job Hunter

Find jobs in Canada, save postings before they disappear and track applications and follow-ups in a list or on a board.

**Local use only.** Job Hunter has no sign-in. Keep it on loopback. [What leaves your computer](docs/integrations.md)

## Run locally

With Node.js 26, pnpm 12.26.0 and Docker Compose installed, start Docker and run these commands from the project root.

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env
docker compose up -d --wait
pnpm db:migrate
pnpm dev:api
```

In a second terminal, run `pnpm dev:web` and open [Job Hunter](http://127.0.0.1:5173).

Open **Job tracker → Add job** and paste a link. If the site blocks imports, choose **Paste text**. To find new matches, set your preferences in **Profile**, enable FreeHire in **Settings → Integrations** and open **Search**.

[Development](docs/development.md) · [Discovery and API](docs/discovery.md) · [Backlog](docs/features/README.md) · [MIT license](LICENSE)
