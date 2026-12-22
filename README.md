# Outpost

A personal workspace for your job search.

Find roles that fit, track your applications and know when to follow up. Outpost keeps your job search organized from the first application to the offer.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Express](https://img.shields.io/badge/Express-000000?style=flat-square&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)

## Features

- Discover jobs based on your preferences.
- Track applications throughout the hiring process.
- Keep notes, application history and follow-ups together.
- Manage employer preferences and exclusions.
- Schedule searches for new opportunities.

## Getting started

### Prerequisites

- Git
- [Node.js](https://nodejs.org/) 26
- [pnpm](https://pnpm.io/) 12.26.0
- [Docker](https://www.docker.com/) with Docker Compose

### Installation

1. Clone the repository.

   ```sh
   git clone https://github.com/Coreylantz/Outpost.git
   cd Outpost
   ```

2. Install dependencies.

   ```sh
   pnpm install
   ```

3. Configure the environment.

   ```sh
   cp -n .env.example .env
   ```

4. Start Docker, then set up PostgreSQL 17. If you already have a Job Hunter database, follow the [database upgrade](docs/development.md#upgrade-an-existing-database) first.

   ```sh
   docker compose up -d --wait
   pnpm db:migrate
   ```

### Run the app

Start the API and web app in separate terminals from the repository root.

```sh
pnpm dev:api
```

```sh
pnpm dev:web
```

Open [Outpost](http://127.0.0.1:5173).

## Roadmap

- [ ] Manage resume versions.
- [ ] See how your experience matches a role.
- [ ] Get reminders for interviews and follow-ups.
- [ ] Review suggested answers before applying.
- [ ] Connect an assistant through MCP.

## License

[MIT](LICENSE)
