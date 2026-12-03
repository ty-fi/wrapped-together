# Wrapped Together

An invite-only site where friends post their ten favorite albums of the year. It adds everyone's lists into one chart, makes each person a poster for social media, and maps who invited whom and who shares taste with whom.

Status: in development.

- [PRODUCT.md](PRODUCT.md): what it is and who it's for
- [DESIGN.md](DESIGN.md): visual system
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, data model, flows
- [docs/PLAN.md](docs/PLAN.md): execution plan

Stack: Vite + Svelte on Cloudflare Pages (`wrapped-together.pages.dev`), Supabase (Postgres, Auth, Edge Functions, Storage), iTunes Search API for album data.

## Develop

```bash
cd web
cp .env.example .env.local   # add the Supabase anon key
npm install
npm run dev                  # http://localhost:5173
npm test                     # unit tests
npm run check                # type check
```

Database (from the repo root, Docker required for the local stack):

```bash
supabase start               # local Postgres + Auth
supabase db reset            # apply migrations + seed locally
supabase db push             # apply migrations to the linked project
```
