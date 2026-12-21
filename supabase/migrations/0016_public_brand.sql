-- 0016: Public workspace brand lookup for the sign-in screen

create or replace function public.public_brand(p_slug text, p_app_key text default 'work')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name',    w.name,
    'company', coalesce(s.data ->> 'BRAND_COMPANY', ''),
    'system',  coalesce(s.data ->> 'BRAND_SYSTEM',  ''),
    'tagline', coalesce(s.data ->> 'BRAND_TAGLINE', ''),
    'logo',    coalesce(s.data ->> 'BRAND_LOGO',    '')
  )
  from public.workspaces w
  left join public.workspace_settings s
    on s.workspace_id = w.id
   and s.app_key = p_app_key
  where w.slug = p_slug;
$$;

comment on function public.public_brand(text, text) is
  'Branding only (company, system, tagline, logo) for a workspace sign-in screen. Readable by anon by design.';

revoke all on function public.public_brand(text, text) from public, authenticated, anon;
grant execute on function public.public_brand(text, text) to anon, authenticated;
