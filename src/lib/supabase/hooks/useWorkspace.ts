import { useCallback, useEffect, useState } from 'react';
import { getEnv } from '../env';
import { toDataError, type DataError } from '../errors';
import { subscribeWorkspace } from '../realtime';
import { resolveWorkspace, type WorkspaceContext } from '../workspace';
import { useSession } from './useSession';

export interface WorkspaceState {
  readonly context: WorkspaceContext | null;
  readonly loading: boolean;
  readonly error: DataError | null;
  /** Signed in, but no active membership for this workspace. */
  readonly noAccess: boolean;
  readonly refresh: () => void;
}

/** Resolves the signed-in user's workspace + role, and re-resolves when an admin changes it. */
export function useWorkspace(): WorkspaceState {
  const { session, loading: sessionLoading } = useSession();
  const [context, setContext] = useState<WorkspaceContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DataError | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (sessionLoading) return;
    if (!userId) {
      setContext(null);
      setNoAccess(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const env = getEnv();
    setLoading(true);
    resolveWorkspace(userId, env.appKey, env.workspaceSlug)
      .then((ctx) => {
        if (cancelled) return;
        setContext(ctx);
        setNoAccess(ctx === null || !ctx.member.active);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(toDataError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, sessionLoading, version]);

  const workspaceId = context?.workspaceId ?? null;
  const appKey = context?.appKey ?? null;
  useEffect(() => {
    if (!workspaceId || !appKey) return;
    return subscribeWorkspace({ workspaceId, appKey }, { onMembers: refresh }, { records: false, config: true });
  }, [workspaceId, appKey, refresh]);

  return { context, loading: loading || sessionLoading, error, noAccess, refresh };
}
