# Contributing to Quill Backend

Thank you for contributing to `quill-backend`.

## Local Setup

1. Ensure Node.js 20+ is installed (`.nvmrc` specifies `20`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env.local` and configure Neon Postgres (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`), Vercel Blob, Better Auth, and `CORS_ALLOWED_ORIGINS`.
4. Apply database migrations and seed initial verified records if working against a clean database:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Start the local API server on port `4000`:
   ```bash
   npm run dev
   ```

## Quality Checks

Before opening a pull request, verify all checks pass cleanly:

```bash
npm test
npm run db:check
npm run typecheck
npm run lint
npm run build
```

See [docs/database-workflow.md](./docs/database-workflow.md) for schema modification and migration rules.

## Pull Request Guidelines

- Keep route contracts consistent (`{ ok: true, data }` / `{ ok: false, error }`).
- Validate all incoming request payloads with Zod schemas in `src/lib/validation/schemas.ts`.
- Never commit `.env.local`, secrets, or generated build outputs.
- Update `README.md` and `src/app/route.ts` whenever new public or admin endpoints are added.
