import { authFetch } from './firebase';

export type OfflineActionType = 'feeding' | 'production' | 'task_complete' | 'health_observation';

export interface OfflineQueueItem {
  clientTxId: string;
  actionType: OfflineActionType;
  label: string;
  payload: Record<string, unknown>;
  createdAt: string;
  userEmail: string;
  status: 'pending' | 'syncing' | 'failed';
  errorMessage?: string;
}

const STORAGE_KEY = 'farma_offline_sync_queue_v1';

export function loadOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function enqueueOfflineAction(
  actionType: OfflineActionType,
  label: string,
  payload: Record<string, unknown>,
  userEmail: string,
): OfflineQueueItem {
  const item: OfflineQueueItem = {
    clientTxId: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    actionType,
    label,
    payload,
    createdAt: new Date().toISOString(),
    userEmail,
    status: 'pending',
  };
  const next = [item, ...loadOfflineQueue()];
  saveOfflineQueue(next);
  return item;
}

export async function flushOfflineQueue(): Promise<{
  syncedCount: number;
  remaining: OfflineQueueItem[];
}> {
  const current = loadOfflineQueue();
  if (current.length === 0) {
    return { syncedCount: 0, remaining: [] };
  }

  const res = await authFetch('/api/sync/offline', {
    method: 'POST',
    body: JSON.stringify({
      items: current.map((i) => ({
        clientTxId: i.clientTxId,
        actionType: i.actionType,
        payload: i.payload,
      })),
    }),
  });

  if (!res.ok) {
    throw new Error('Sync request rejected by server');
  }

  const data = (await res.json()) as {
    results: Array<{ clientTxId: string; status: 'synced' | 'duplicate' | 'error'; message?: string }>;
  };

  const resultMap = new Map(data.results.map((r) => [r.clientTxId, r]));
  let syncedCount = 0;
  const remaining: OfflineQueueItem[] = [];

  for (const item of current) {
    const r = resultMap.get(item.clientTxId);
    if (r && (r.status === 'synced' || r.status === 'duplicate')) {
      syncedCount += 1;
    } else {
      remaining.push({
        ...item,
        status: 'failed',
        errorMessage: r?.message || 'Pending retry',
      });
    }
  }

  saveOfflineQueue(remaining);
  return { syncedCount, remaining };
}
