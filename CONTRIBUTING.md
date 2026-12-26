# Contributing

Contributions are welcome: bug reports, ideas, fixes. For a significant change, please open an issue first to discuss it.

You need Node.js 24, Docker and pnpm (through Corepack: `npm install -g corepack@latest && corepack enable`).

```sh
pnpm install
docker compose -f docker-compose.dev.yml up -d   # development database
cp apps/server/.env.example apps/server/.env
pnpm dev                                         # API on :9000, interface on :9001
```

On first launch, the setup code is `vercio-dev-setup`.

| Command                                      | Effect                                                           |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm dev`                                   | Server and interface with live reload                            |
| `pnpm test`                                  | Tests (API tests need `TEST_DATABASE_URL`, a throwaway database) |
| `pnpm lint`, `pnpm typecheck`, `pnpm format` | Checks and formatting                                            |
| `pnpm --filter @vercio/server db:generate`   | New migration after a schema change                              |

The code is organised in three parts:

```
apps/server       API (Fastify, PostgreSQL with Drizzle, Docker control)
apps/web          Interface (React, Vite, shadcn/ui)
packages/shared   Shared types and validation
```
