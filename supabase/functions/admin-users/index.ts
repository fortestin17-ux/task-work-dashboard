/**
 * admin-users — RBAC account management for Task System dashboards.
 *
 * Only an ACTIVE ADMIN of the target workspace may call this function. It is the only code
 * that holds the service-role key, which is required to create/ban/delete Supabase Auth users.
 *
 * POST body (JSON), one of:
 *   { action: "create",       workspaceId, appKey, email, password, displayName, role, empCode, grants }
 *   { action: "set_password", workspaceId, userId, password }
 *   { action: "set_active",   workspaceId, userId, active }
 *   { action: "delete",       workspaceId, userId }
 *   { action: "set_role",     workspaceId, appKey, userId, role }
 *   { action: "save_members", workspaceId, appKey, members: [{ userId, displayName, role, empCode, grants, menus }] }
 *
 * set_role is what the Staff master role dropdown calls. It delegates to the
 * public.admin_set_member_role() transaction, which writes workspace_members.role and
 * member_app_access.grants together, deriving the grants from the role matrix stored in
 * workspace_settings.data->'ROLE_GRANTS'.
 *
 * save_members is how the Settings UI persists role and permission edits. It runs with the
 * service-role key after the caller's JWT has been verified as an active admin of the
 * workspace, so a drifted RLS policy on workspace_members / member_app_access can never
 * make a legitimate admin edit fail.
 *
 * Deploy: npx supabase functions deploy admin-users   (JWT verification stays ON)
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

type Role = 'admin' | 'manager' | 'employee';
type Action = 'read' | 'create' | 'update' | 'delete';
type Grants = '*' | Record<string, Action[]>;

type AdminRequest =
  | {
      action: 'create';
      workspaceId: string;
      appKey: string;
      email: string;
      password: string;
      displayName: string;
      role: Role;
      empCode: string | null;
      grants: Grants;
    }
  | { action: 'set_password'; workspaceId: string; userId: string; password: string }
  | { action: 'set_active'; workspaceId: string; userId: string; active: boolean }
  | { action: 'delete'; workspaceId: string; userId: string }
  | { action: 'set_role'; workspaceId: string; appKey: string; userId: string; role: Role }
  | { action: 'save_members'; workspaceId: string; appKey: string; members: MemberPatch[] };

interface MemberPatch {
  readonly userId: string;
  readonly displayName: string | null;
  readonly role: Role | null;
  readonly empCode: string | null;
  readonly empCodeSet: boolean;
  readonly grants: Grants | null;
  readonly menus: Record<string, boolean> | null;
  readonly menusSet: boolean;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APP_KEY = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MIN_PASSWORD = 8;
const BAN_FOREVER = '876000h';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== 'string') throw new HttpError(400, 'invalid_request', `"${key}" must be a string`);
  return value.trim();
}

function uuid(body: Record<string, unknown>, key: string): string {
  const value = str(body, key);
  if (!UUID.test(value)) throw new HttpError(400, 'invalid_request', `"${key}" must be a UUID`);
  return value;
}

function password(body: Record<string, unknown>): string {
  const value = body.password;
  if (typeof value !== 'string' || value.length < MIN_PASSWORD) {
    throw new HttpError(400, 'weak_password', `Password must be at least ${MIN_PASSWORD} characters.`);
  }
  return value;
}

function parseGrants(value: unknown): Grants {
  if (value === '*') return '*';
  if (!isRecord(value)) return {};
  const out: Record<string, Action[]> = {};
  for (const [module, actions] of Object.entries(value)) {
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(module) || !Array.isArray(actions)) continue;
    out[module] = actions.filter(
      (a): a is Action => a === 'read' || a === 'create' || a === 'update' || a === 'delete',
    );
  }
  return out;
}

function parseRequest(raw: unknown): AdminRequest {
  if (!isRecord(raw)) throw new HttpError(400, 'invalid_request', 'Body must be a JSON object');
  const action = raw.action;
  const workspaceId = uuid(raw, 'workspaceId');

  switch (action) {
    case 'create': {
      const email = str(raw, 'email').toLowerCase();
      if (!EMAIL.test(email)) throw new HttpError(400, 'invalid_email', 'Enter a valid email address.');
      const appKey = str(raw, 'appKey');
      if (!APP_KEY.test(appKey)) throw new HttpError(400, 'invalid_request', '"appKey" is invalid');
      const role = raw.role;
      if (role !== 'admin' && role !== 'manager' && role !== 'employee') {
        throw new HttpError(400, 'invalid_request', '"role" must be admin, manager or employee');
      }
      const empCodeRaw = raw.empCode;
      const empCode = typeof empCodeRaw === 'string' && empCodeRaw.trim() ? empCodeRaw.trim().slice(0, 40) : null;
      const displayName = typeof raw.displayName === 'string' ? raw.displayName.trim().slice(0, 120) : '';
      return {
        action,
        workspaceId,
        appKey,
        email,
        password: password(raw),
        displayName: displayName || email.split('@')[0] || email,
        role,
        empCode,
        grants: parseGrants(raw.grants),
      };
    }
    case 'set_role': {
      const appKey = str(raw, 'appKey');
      if (!APP_KEY.test(appKey)) throw new HttpError(400, 'invalid_request', '"appKey" is invalid');
      const role = raw.role;
      if (role !== 'admin' && role !== 'manager' && role !== 'employee') {
        throw new HttpError(400, 'invalid_request', '"role" must be admin, manager or employee');
      }
      return { action, workspaceId, appKey, userId: uuid(raw, 'userId'), role };
    }
    case 'save_members': {
      const appKey = str(raw, 'appKey');
      if (!APP_KEY.test(appKey)) throw new HttpError(400, 'invalid_request', '"appKey" is invalid');
      if (!Array.isArray(raw.members)) throw new HttpError(400, 'invalid_request', '"members" must be an array');
      if (raw.members.length > 200) throw new HttpError(400, 'invalid_request', 'Too many members in one call');
      const members = raw.members.map((entry): MemberPatch => {
        if (!isRecord(entry)) throw new HttpError(400, 'invalid_request', 'Each member must be an object');
        const userId = uuid(entry, 'userId');
        const role = entry.role;
        if (role !== undefined && role !== 'admin' && role !== 'manager' && role !== 'employee') {
          throw new HttpError(400, 'invalid_request', '"role" must be admin, manager or employee');
        }
        const hasEmp = Object.prototype.hasOwnProperty.call(entry, 'empCode');
        const empRaw = entry.empCode;
        const hasMenus = Object.prototype.hasOwnProperty.call(entry, 'menus');
        return {
          userId,
          displayName: typeof entry.displayName === 'string' ? entry.displayName.trim().slice(0, 120) : null,
          role: (role as Role | undefined) ?? null,
          empCode: typeof empRaw === 'string' && empRaw.trim() ? empRaw.trim().slice(0, 40) : null,
          empCodeSet: hasEmp,
          grants: entry.grants === undefined ? null : parseGrants(entry.grants),
          menus: isRecord(entry.menus)
            ? Object.fromEntries(
                Object.entries(entry.menus).filter((pair): pair is [string, boolean] => typeof pair[1] === 'boolean'),
              )
            : null,
          menusSet: hasMenus,
        };
      });
      return { action, workspaceId, appKey, members };
    }
    case 'set_password':
      return { action, workspaceId, userId: uuid(raw, 'userId'), password: password(raw) };
    case 'set_active':
      if (typeof raw.active !== 'boolean') throw new HttpError(400, 'invalid_request', '"active" must be a boolean');
      return { action, workspaceId, userId: uuid(raw, 'userId'), active: raw.active };
    case 'delete':
      return { action, workspaceId, userId: uuid(raw, 'userId') };
    default:
      throw new HttpError(400, 'invalid_request', 'Unknown action');
  }
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function requireAdmin(admin: SupabaseClient, workspaceId: string, callerId: string): Promise<void> {
  const { data, error } = await admin
    .from('workspace_members')
    .select('role, active')
    .eq('workspace_id', workspaceId)
    .eq('user_id', callerId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'db_error', error.message);
  if (!data || data.role !== 'admin' || data.active !== true) {
    throw new HttpError(403, 'forbidden', 'Only workspace admins can manage accounts.');
  }
  // Multi-company: this endpoint runs with the service-role key, so RLS cannot switch an
  // inactive company off here. Refuse every action for a deactivated company.
  const { data: company, error: companyError } = await admin
    .from('workspaces')
    .select('active')
    .eq('id', workspaceId)
    .maybeSingle();
  if (companyError) throw new HttpError(500, 'db_error', companyError.message);
  if (!company || company.active !== true) {
    throw new HttpError(403, 'company_inactive', 'This company is not active.');
  }
}

async function requireTargetMember(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string,
): Promise<{ role: Role; active: boolean }> {
  const { data, error } = await admin
    .from('workspace_members')
    .select('role, active')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'db_error', error.message);
  if (!data) throw new HttpError(404, 'not_found', 'That account is not a member of this workspace.');
  return { role: data.role as Role, active: data.active === true };
}

function mapDbError(message: string, code: string | undefined): HttpError {
  if (code === 'P0001' || /last_admin/.test(message)) {
    return new HttpError(409, 'last_admin', 'A workspace needs at least one active admin.');
  }
  if (code === 'P0002' || /not a member of this workspace/.test(message)) {
    return new HttpError(404, 'not_found', 'That account is not a member of this workspace.');
  }
  if (code === '42501') return new HttpError(403, 'forbidden', 'Only workspace admins can manage accounts.');
  if (code === '28000') return new HttpError(401, 'unauthenticated', 'Invalid or expired session.');
  if (code === '23505') {
    return new HttpError(409, 'conflict', 'That employee code is already linked to another account.');
  }
  if (code === '23503') return new HttpError(400, 'invalid_request', 'Unknown workspace or dashboard.');
  return new HttpError(500, 'db_error', message);
}

/** Same source admin_set_member_role() reads: workspace_settings.data->'ROLE_GRANTS'->role. */
async function resolveRoleTemplateGrants(
  admin: SupabaseClient,
  workspaceId: string,
  appKey: string,
  role: 'manager' | 'employee',
): Promise<Grants> {
  const { data, error } = await admin
    .from('workspace_settings')
    .select('data')
    .eq('workspace_id', workspaceId)
    .eq('app_key', appKey)
    .maybeSingle();
  if (error) throw new HttpError(500, 'db_error', error.message);
  const roleGrants = isRecord(data?.data) ? (data!.data as Record<string, unknown>).ROLE_GRANTS : undefined;
  const template = isRecord(roleGrants) ? roleGrants[role] : undefined;
  return isRecord(template) ? parseGrants(template) : {};
}

async function handleCreate(admin: SupabaseClient, req: Extract<AdminRequest, { action: 'create' }>) {
  const { data: app, error: appError } = await admin.from('apps').select('app_key').eq('app_key', req.appKey).maybeSingle();
  if (appError) throw new HttpError(500, 'db_error', appError.message);
  if (!app) throw new HttpError(400, 'invalid_request', `Dashboard "${req.appKey}" is not registered.`);

  const { data: existingId, error: findError } = await admin.rpc('admin_find_user_id', { p_email: req.email });
  if (findError) throw new HttpError(500, 'db_error', findError.message);

  let userId = typeof existingId === 'string' ? existingId : null;
  const existingUser = userId !== null;

  if (userId) {
    const { data: membership } = await admin
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', req.workspaceId)
      .eq('user_id', userId)
      .maybeSingle();
    if (membership) throw new HttpError(409, 'already_member', 'An account with that email already exists in this workspace.');
    // Existing Auth user (member of another workspace): keep their password untouched.
  } else {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: req.email,
      password: req.password,
      email_confirm: true,
      user_metadata: { display_name: req.displayName },
    });
    if (createError || !created.user) {
      const status = createError?.status === 422 ? 400 : 500;
      throw new HttpError(status, 'auth_error', createError?.message ?? 'Could not create the user.');
    }
    userId = created.user.id;
  }

  const { error: memberError } = await admin.from('workspace_members').insert({
    workspace_id: req.workspaceId,
    user_id: userId,
    email: req.email,
    display_name: req.displayName,
    role: req.role,
    emp_code: req.empCode,
    active: true,
  });
  if (memberError) {
    if (!existingUser) await admin.auth.admin.deleteUser(userId); // roll back the orphan Auth user
    throw mapDbError(memberError.message, memberError.code);
  }

  // admin -> '*'; employee -> the grants the form submitted (admin picks them per account at
  // creation time); manager -> the stored ROLE_GRANTS template, same source admin_set_member_role()
  // uses, so a manager created here and a manager promoted later end up with the same grants.
  const grants: Grants =
    req.role === 'admin'
      ? '*'
      : req.role === 'manager'
        ? await resolveRoleTemplateGrants(admin, req.workspaceId, req.appKey, 'manager')
        : req.grants;

  const { error: accessError } = await admin.from('member_app_access').insert({
    workspace_id: req.workspaceId,
    user_id: userId,
    app_key: req.appKey,
    grants,
  });
  if (accessError) {
    await admin.from('workspace_members').delete().eq('workspace_id', req.workspaceId).eq('user_id', userId);
    if (!existingUser) await admin.auth.admin.deleteUser(userId);
    throw mapDbError(accessError.message, accessError.code);
  }

  return { userId, existingUser };
}

/**
 * Changes one member's role and applies that role's permission matrix in a single
 * transaction (public.admin_set_member_role). The matrix is read server-side from
 * workspace_settings.data->'ROLE_GRANTS', so the browser never decides what a role
 * is allowed to do: admin -> '*', manager/employee -> their stored JSON template.
 */
async function handleSetRole(
  admin: SupabaseClient,
  req: Extract<AdminRequest, { action: 'set_role' }>,
  actorId: string,
): Promise<{ member: unknown }> {
  const { data, error } = await admin.rpc('admin_set_member_role', {
    p_workspace: req.workspaceId,
    p_app: req.appKey,
    p_user: req.userId,
    p_role: req.role,
    p_actor: actorId,
  });
  if (error) throw mapDbError(error.message, error.code);
  return { member: data };
}

/**
 * Persists role / name / employee-link / grants edits for several members at once.
 * Runs on the service-role client, so RLS on workspace_members and member_app_access
 * cannot reject a change an admin is allowed to make. Every member is still verified to
 * belong to the caller's workspace first, so this cannot reach another tenant's rows.
 */
async function handleSaveMembers(
  admin: SupabaseClient,
  req: Extract<AdminRequest, { action: 'save_members' }>,
): Promise<{ saved: number }> {
  if (req.members.length === 0) return { saved: 0 };

  const ids = [...new Set(req.members.map((m) => m.userId))];
  const { data: existing, error: loadError } = await admin
    .from('workspace_members')
    .select('user_id, role, active')
    .eq('workspace_id', req.workspaceId)
    .in('user_id', ids);
  if (loadError) throw new HttpError(500, 'db_error', loadError.message);

  const known = new Map((existing ?? []).map((row) => [row.user_id as string, row]));
  for (const id of ids) {
    if (!known.has(id)) throw new HttpError(404, 'not_found', 'That account is not a member of this workspace.');
  }

  // Lock-out protection mirrors the database trigger, with a clearer message.
  const demoted = req.members.filter(
    (m) => m.role !== null && m.role !== 'admin' && known.get(m.userId)?.role === 'admin' && known.get(m.userId)?.active === true,
  ).length;
  if (demoted > 0) {
    const { count, error: countError } = await admin
      .from('workspace_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('workspace_id', req.workspaceId)
      .eq('role', 'admin')
      .eq('active', true);
    if (countError) throw new HttpError(500, 'db_error', countError.message);
    if ((count ?? 0) - demoted < 1) {
      throw new HttpError(409, 'last_admin', 'A workspace needs at least one active admin.');
    }
  }

  // Two phases so moving an employee code between accounts never trips the
  // (workspace_id, emp_code) unique index halfway through.
  for (const m of req.members) {
    if (!m.empCodeSet) continue;
    const { error } = await admin
      .from('workspace_members')
      .update({ emp_code: null })
      .eq('workspace_id', req.workspaceId)
      .eq('user_id', m.userId);
    if (error) throw mapDbError(error.message, error.code);
  }

  for (const m of req.members) {
    const patch: Record<string, unknown> = {};
    if (m.displayName !== null) patch.display_name = m.displayName;
    if (m.role !== null) patch.role = m.role;
    if (m.empCodeSet) patch.emp_code = m.empCode;
    if (Object.keys(patch).length === 0) continue;
    const { error } = await admin
      .from('workspace_members')
      .update(patch)
      .eq('workspace_id', req.workspaceId)
      .eq('user_id', m.userId);
    if (error) throw mapDbError(error.message, error.code);
  }

  // `grants` is the authoritative field: the row is only rewritten when the caller sent it,
  // so a patch that carried menus alone can never blank out an account's permissions.
  const accessRows = req.members
    .filter((m) => m.grants !== null)
    .map((m) => ({
      workspace_id: req.workspaceId,
      user_id: m.userId,
      app_key: req.appKey,
      grants: m.grants,
      menus: m.menusSet ? m.menus : null,
    }));

  if (accessRows.length > 0) {
    const { error } = await admin
      .from('member_app_access')
      .upsert(accessRows, { onConflict: 'workspace_id,user_id,app_key' });
    if (error) throw mapDbError(error.message, error.code);
  }

  return { saved: req.members.length };
}

async function syncBan(admin: SupabaseClient, userId: string): Promise<void> {
  // Ban the Auth user only when no active membership remains anywhere.
  const { count, error } = await admin
    .from('workspace_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('active', true);
  if (error) throw new HttpError(500, 'db_error', error.message);
  const { error: banError } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: (count ?? 0) > 0 ? 'none' : BAN_FOREVER,
  });
  if (banError) throw new HttpError(500, 'auth_error', banError.message);
}

Deno.serve(async (request: Request): Promise<Response> => {
  const cors = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed', message: 'Use POST' }, cors);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) throw new HttpError(500, 'misconfigured', 'Function environment is incomplete.');

    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) throw new HttpError(401, 'unauthenticated', 'Missing bearer token.');

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const { data: caller, error: callerError } = await admin.auth.getUser(token);
    if (callerError || !caller.user) throw new HttpError(401, 'unauthenticated', 'Invalid or expired session.');

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'invalid_request', 'Body must be valid JSON');
    }
    const req = parseRequest(body);
    await requireAdmin(admin, req.workspaceId, caller.user.id);

    switch (req.action) {
      case 'create': {
        const result = await handleCreate(admin, req);
        return json(200, { ok: true, ...result }, cors);
      }

      case 'set_role': {
        const result = await handleSetRole(admin, req, caller.user.id);
        return json(200, { ok: true, ...result }, cors);
      }

      case 'save_members': {
        const result = await handleSaveMembers(admin, req);
        return json(200, { ok: true, ...result }, cors);
      }

      case 'set_password': {
        await requireTargetMember(admin, req.workspaceId, req.userId);
        const { error } = await admin.auth.admin.updateUserById(req.userId, { password: req.password });
        if (error) throw new HttpError(error.status === 422 ? 400 : 500, 'auth_error', error.message);
        return json(200, { ok: true }, cors);
      }

      case 'set_active': {
        if (req.userId === caller.user.id && !req.active) {
          throw new HttpError(400, 'self_disable', 'You cannot disable your own account.');
        }
        await requireTargetMember(admin, req.workspaceId, req.userId);
        const { error } = await admin
          .from('workspace_members')
          .update({ active: req.active })
          .eq('workspace_id', req.workspaceId)
          .eq('user_id', req.userId);
        if (error) throw mapDbError(error.message, error.code);
        await syncBan(admin, req.userId);
        return json(200, { ok: true }, cors);
      }

      case 'delete': {
        if (req.userId === caller.user.id) {
          throw new HttpError(400, 'self_delete', 'You cannot delete your own account.');
        }
        await requireTargetMember(admin, req.workspaceId, req.userId);
        const { error } = await admin
          .from('workspace_members')
          .delete()
          .eq('workspace_id', req.workspaceId)
          .eq('user_id', req.userId);
        if (error) throw mapDbError(error.message, error.code);

        const { count } = await admin
          .from('workspace_members')
          .select('user_id', { count: 'exact', head: true })
          .eq('user_id', req.userId);
        if ((count ?? 0) === 0) {
          const { error: deleteError } = await admin.auth.admin.deleteUser(req.userId);
          if (deleteError) throw new HttpError(500, 'auth_error', deleteError.message);
        }
        return json(200, { ok: true }, cors);
      }
    }
  } catch (err: unknown) {
    if (err instanceof HttpError) return json(err.status, { error: err.code, message: err.message }, cors);
    console.error('admin-users unexpected error', err);
    return json(500, { error: 'internal', message: 'Unexpected error' }, cors);
  }
});
