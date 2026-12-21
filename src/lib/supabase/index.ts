export {
  getEnv,
  EnvConfigError,
  COMPANY_ROUTE_PREFIX,
  SELECT_COMPANY_PATH,
  companySlugFromPath,
  companyPath,
  companyUrl,
  showCanonicalCompanyPath,
  type SupabaseEnv,
} from './env';
export { getSupabase, authStorageKey, type TypedSupabaseClient } from './client';
export type { Database, Json, JsonObject, MemberRole, Tables } from './database.types';
export { DataError, toDataError, type DataErrorCode } from './errors';
export { isJsonObject, asJsonObject, asString, asNumber, toJson, toJsonObject, jsonEqual } from './json';
export {
  getSession,
  signInWithPassword,
  signUpWithPassword,
  signInWithGoogle,
  signOut,
  onAuthStateChange,
  sendPasswordResetEmail,
  updateOwnPassword,
  readAuthRedirect,
  isValidEmail,
  normalizeEmail,
  SignInError,
  type SignInFailureReason,
  type AuthRedirectInfo,
} from './auth';
export {
  resolveWorkspace,
  listMyWorkspaces,
  listMembers,
  updateMemberProfile,
  upsertMemberAccess,
  listAppModules,
  memberCan,
  parseGrants,
  parseMenus,
  grantsToJson,
  PERM_ACTIONS,
  type PermAction,
  type Grants,
  type ModuleGrants,
  type MenuOverrides,
  type Workspace,
  type WorkspaceMember,
  type WorkspaceScope,
  type WorkspaceContext,
  type MemberProfilePatch,
} from './workspace';
export {
  fetchSettings,
  patchSettings,
  fetchSecrets,
  patchSecrets,
  diffTopLevel,
  isEmptyPatch,
  type JsonPatch,
} from './settings';
export {
  createRecordsRepository,
  rowToDoc,
  type RecordDoc,
  type RecordDelta,
  type RecordsRepository,
  type UpsertOutcome,
} from './records';
export { insertAudit, fetchAudit, deleteAudit, type AuditEntry, type AuditInput } from './audit';
export { reportClientError, type ClientErrorInput, type ClientErrorKind } from './clientErrors';
export { primePublicBrand } from './publicBrand';
export { uploadFile, signedFileUrl, removeFile, copyFile, type UploadedFile } from './files';
export {
  fetchTaskScores,
  upsertTaskScore,
  deleteTaskScore,
  type TaskScore,
  type TaskScoreMap,
} from './scores';
export {
  createMember,
  saveMembers,
  setMemberRole,
  setMemberPassword,
  setMemberActive,
  deleteMember,
  type CreateMemberInput,
  type CreateMemberResult,
  type SaveMemberInput,
} from './admin';
export {
  subscribeWorkspace,
  type RealtimeStatus,
  type RecordChange,
  type WorkspaceRealtimeHandlers,
  type WorkspaceRealtimeOptions,
} from './realtime';
