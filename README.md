# Task Work Dashboard

A company-wide work management dashboard: tasks and assignment, calendar and timetable, daily reports, team chat, notices, performance index, and an admin console with roles and permissions. Multi-company, multi-language, with realtime sync.

**Stack:** Vite · TypeScript · React 19 · Supabase (Postgres, Auth, Realtime, Storage, Edge Functions) · static hosting (Cloudflare Pages configuration included)

## Run it now — no database needed

```bash
npm install
npm run dev        # http://localhost:5173
```

With `VITE_SUPABASE_URL` unset, the app starts in **demo mode**: you are signed in as a demo admin with sample tasks, reports and notices. Everything is stored in your browser only. Use the buttons at the bottom right to switch between the admin, manager and employee views.

## Features

- **Tasks** – assignment board, task history with approval stages, attachments, comments, scoring (admin/manager only).
- **Calendar and timetable** – company schedule; task due dates appear automatically.
- **Daily reports** – per-employee slots with submit and approve flow, PDF export.
- **Chat** – 1:1 and group messaging.
- **Notices and idea box.**
- **Performance index** – approved-task scoring.
- **Admin console** – employee master, roles (admin, manager, employee), per-module permission matrix, menu management, branding, audit log, backups, integrations.
- **Multi-company** – one deployment serves several companies at `/c/<slug>`, isolated by row-level security.
- **Languages** – English, Korean, Vietnamese, Chinese, Arabic, Greek, Hindi, Italian, Punjabi, Tagalog and more.
- **Realtime sync** across browsers, notification sounds, themes, dashboard backgrounds and login themes.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Dev server |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the build |

## Connect a database

See [docs/SETUP.md](docs/SETUP.md).

## Layout

```
src/           app boot, Supabase data layer (src/lib/supabase), auth screens, demo mode
public/legacy/ dashboard UI (app.js) and translations
supabase/      migrations (ordered SQL), bootstrap.sql, Edge Function admin-users
```
