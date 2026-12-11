import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { listCollectionDocs, subscribeCollectionDocs } from '../services/firestoreService';
import type { AuditEnvelope } from '../types/garage';

interface UseCollectionOptions {
  realtime?: boolean;
  maxDocs?: number;
  filterBranch?: boolean;
}

function getTimeMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

export function useFirestoreCollection<T extends AuditEnvelope>(
  collectionName: string,
  options: UseCollectionOptions = {},
) {
  const { authReady, userProfile, activeBranchId } = useAuth();
  const [rawData, setRawData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const orgId = userProfile?.organizationId || '';
  const realtime = options.realtime ?? false;
  const maxDocs = options.maxDocs ?? 150;
  const filterBranch = options.filterBranch ?? true;

  const reload = useCallback(async () => {
    if (!authReady || !orgId || !userProfile || userProfile.role === 'customer') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await listCollectionDocs<T>(collectionName, orgId, [], maxDocs);
      setRawData(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, [authReady, orgId, userProfile, collectionName, maxDocs]);

  useEffect(() => {
    if (!authReady || !orgId || !userProfile || userProfile.role === 'customer') {
      setLoading(false);
      return;
    }

    if (realtime) {
      setLoading(true);
      setError(null);
      const unsub = subscribeCollectionDocs<T>(
        collectionName,
        orgId,
        (rows) => {
          setRawData(rows);
          setLoading(false);
        },
        (err) => {
          setError(err.message);
          setLoading(false);
        },
        [],
        maxDocs,
      );
      return unsub;
    } else {
      void reload();
    }
  }, [authReady, orgId, userProfile, realtime, collectionName, maxDocs, reload]);

  const data = useMemo(() => {
    const filtered =
      filterBranch && activeBranchId && activeBranchId !== 'all'
        ? rawData.filter((item) => item.branchId === activeBranchId)
        : rawData;
    return [...filtered].sort((a, b) => getTimeMs(b.createdAt) - getTimeMs(a.createdAt));
  }, [rawData, filterBranch, activeBranchId]);

  return { data, loading, error, reload };
}
