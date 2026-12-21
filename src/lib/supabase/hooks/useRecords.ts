import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JsonObject } from '../database.types';
import { DataError, toDataError } from '../errors';
import { subscribeWorkspace } from '../realtime';
import { createRecordsRepository, type RecordDoc } from '../records';
import type { WorkspaceScope } from '../workspace';

export interface RecordsState {
  readonly rows: RecordDoc[];
  readonly loading: boolean;
  readonly error: DataError | null;
  /** Throws DataError('conflict') and refreshes the row when someone else saved first. */
  readonly upsert: (record: JsonObject & { id: string }) => Promise<RecordDoc>;
  readonly remove: (id: string) => Promise<void>;
  readonly reload: () => Promise<void>;
}

function replaceRow(rows: RecordDoc[], doc: RecordDoc): RecordDoc[] {
  const index = rows.findIndex((row) => row.id === doc.id);
  if (index < 0) return [doc, ...rows];
  const next = rows.slice();
  next[index] = doc;
  return next;
}

/** Live list of one module's documents for the current workspace. */
export function useRecords(scope: WorkspaceScope | null, module: string): RecordsState {
  const [rows, setRows] = useState<RecordDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DataError | null>(null);

  const workspaceId = scope?.workspaceId ?? null;
  const appKey = scope?.appKey ?? null;
  const repo = useMemo(
    () => (workspaceId && appKey ? createRecordsRepository({ workspaceId, appKey }) : null),
    [workspaceId, appKey],
  );

  const reload = useCallback(async () => {
    if (!repo) return;
    setLoading(true);
    try {
      setRows(await repo.list(module));
      setError(null);
    } catch (err: unknown) {
      setError(toDataError(err));
    } finally {
      setLoading(false);
    }
  }, [repo, module]);

  useEffect(() => {
    if (!repo) return;
    void reload();
    return subscribeWorkspace(
      repo.scope,
      {
        onRecord: (change) => {
          if (change.module !== module) return;
          void repo
            .get(module, change.id)
            .then(({ record }) => {
              setRows((current) => (record ? replaceRow(current, record) : current.filter((r) => r.id !== change.id)));
            })
            .catch((err: unknown) => setError(toDataError(err)));
        },
      },
      { records: true, config: false },
    );
  }, [repo, module, reload]);

  const upsert = useCallback(
    async (record: JsonObject & { id: string }) => {
      if (!repo) throw new DataError('unauthenticated', 'No workspace selected.');
      const outcome = await repo.upsert(module, record);
      setRows((current) => replaceRow(current, outcome.record));
      if (outcome.status === 'conflict') {
        throw new DataError('conflict', 'This item was changed by someone else. The latest version was loaded.');
      }
      return outcome.record;
    },
    [repo, module],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!repo) throw new DataError('unauthenticated', 'No workspace selected.');
      await repo.remove(module, id);
      setRows((current) => current.filter((row) => row.id !== id));
    },
    [repo, module],
  );

  return { rows, loading, error, upsert, remove, reload };
}
