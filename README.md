# Nuxt Minimal Starter

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.

## Datenbankmigration für HbA1c-Laborwerte

Bei einer bestehenden `prisma/app.sqlite` ohne Prisma-Migrationshistorie zuerst die vorhandenen Tabellen als Ausgangspunkt markieren und danach die neue Tabelle anlegen:

```bash
DATABASE_URL='file:./prisma/app.sqlite' npx prisma migrate resolve --applied 20261207150000_baseline
DATABASE_URL='file:./prisma/app.sqlite' npx prisma migrate deploy
DATABASE_URL='file:./prisma/app.sqlite' npx prisma generate
```

Bei einer neuen, leeren Datenbank genügt `migrate deploy` gefolgt von `generate`. Vor der Migration einer bestehenden Installation die SQLite-Datei sichern.
