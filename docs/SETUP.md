# Setup

## Demo mode
Run `npm install && npm run dev` with no `.env.local`. Data stays in the browser. Admins can turn sample data on and off under Settings.

## Real backend (Supabase)
1. Create a Supabase project.
2. Authentication: enable Email sign-in and turn off "Allow new users to sign up" (admins create accounts).
3. Apply `supabase/migrations/*.sql` in numeric order (SQL editor, or `supabase link` then `supabase db push`). The migrations use `pg_cron` for scheduled cleanup; enable the extension under Database > Extensions.
4. Create the first admin: Authentication > Users > Add user (tick Auto Confirm), then edit and run `supabase/bootstrap.sql`.
5. Deploy the account-management function: `npm run supabase:functions`. Optionally set the function secret `ALLOWED_ORIGINS` to your site URL.
6. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and optionally `VITE_WORKSPACE_SLUG`.
7. For password-reset emails, configure a custom SMTP provider in Supabase.

## Deploy
`npm run build` outputs static files to `dist/`. Set the same `VITE_` variables in your host's build settings. `public/_headers` holds Cloudflare Pages security headers. Companies are reached at `/c/<slug>`, so the host must serve `index.html` for every path.
