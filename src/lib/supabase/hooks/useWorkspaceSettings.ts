import { useCallback, useEffect, useRef, useState } from 'react';
import type { JsonObject } from '../database.types';
import { toDataError, type DataError } from '../errors';
import { subscribeWorkspace } from '../realtime';
import { diffTopLevel, fetchSettings, isEmptyPatch, patchSettings } from '../settings';
import type { WorkspaceScope } from '../workspace';

export interface WorkspaceSettingsState<T extends JsonObject> {
  readonly settings: T;
  readonly loading: boolean;
  readonly error: DataError | null;
  /** Saves only the top-level keys that changed. Admin/manager only (enforced by the RPC). */
  readonly save: (next: T) => Promise<void>;
  readonly reload: () => Promise<void>;
}

/**
 * Shared settings for one dashboard, loaded from Supabase on mount and kept live through
 * Realtime — an admin's change shows up on every employee PC without a reload.
 */
export function useWorkspaceSettings<T extends JsonObject>(
  scope: WorkspaceScope | null,
  defaults: T,
): WorkspaceSettingsState<T> {
  const [settings, setSettings] = useState<T>(defaults);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DataError | null>(null);
  const serverRef = useRef<JsonObject>({});
  const defaultsRef = useRef(defaults);

  const workspaceId = scope?.workspaceId ?? null;
  const appKey = scope?.appKey ?? null;

  const reload = useCallback(async () => {
    if (!workspaceId || !appKey) return;
    setLoading(true);
    try {
      const data = await fetchSettings({ workspaceId, appKey });
      serverRef.current = data;
      setSettings({ ...defaultsRef.current, ...data });
      setError(null);
    } catch (err: unknown) {
      setError(toDataError(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, appKey]);

  useEffect(() => {
    if (!workspaceId || !appKey) return;
    void reload();
    return subscribeWorkspace(
      { workspaceId, appKey },
      { onSettings: () => void reload() },
      { records: false, config: true },
    );
  }, [workspaceId, appKey, reload]);

  const save = useCallback(
    async (next: T) => {
      if (!workspaceId || !appKey) throw toDataError(new Error('No workspace selected.'));
      const patch = diffTopLevel(serverRef.current, next);
      if (isEmptyPatch(patch)) return;
      const previous = settings;
      setSettings(next);
      try {
        const data = await patchSettings({ workspaceId, appKey }, patch);
        serverRef.current = data;
        setSettings({ ...defaultsRef.current, ...data });
      } catch (err: unknown) {
        setSettings(previous);
        const mapped = toDataError(err);
        setError(mapped);
        throw mapped;
      }
    },
    [workspaceId, appKey, settings],
  );

  return { settings, loading, error, save, reload };
}
