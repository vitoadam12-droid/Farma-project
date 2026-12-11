import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Home,
  PlusCircle,
  QrCode,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  loadOfflineQueue,
  type OfflineActionType,
  type OfflineQueueItem,
} from '../lib/offlineQueue';
import { useOnlineStatus } from '../lib/usePWA';
import type { SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';
import { QrCodeSvg } from '../components/QrCodeSvg';

interface FieldTask {
  id: number;
  title: string;
  category: string;
  priority: string;
  status: string;
  dueDate: string;
}

export const FieldModeView: React.FC<{ session: SessionPayload; onExitFieldMode: () => void }> = ({
  session,
  onExitFieldMode,
}) => {
  const browserOnline = useOnlineStatus();
  const [simulateOffline, setSimulateOffline] = useState(false);
  const isOnline = browserOnline && !simulateOffline;

  const [tab, setTab] = useState<'home' | 'scan' | 'log' | 'tasks' | 'sync'>('home');
  const [queue, setQueue] = useState<OfflineQueueItem[]>(() => loadOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // QR scanner / manual lookup
  const [qrInput, setQrInput] = useState('FARMA-IND-ID-FH-1001');
  const [scanResult, setScanResult] = useState<{
    type: string;
    record: { name: string; qrCode: string; healthStatus: string };
  } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Cached field tasks & feed/species metadata
  const [tasks, setTasks] = useState<FieldTask[]>([]);
  const [feedTypes, setFeedTypes] = useState<Array<{ id: number; name: string }>>([]);
  const [batches, setBatches] = useState<Array<{ id: number; batchCode: string; name: string; speciesId: number }>>([]);
  const [locations, setLocations] = useState<Array<{ id: number; name: string; farmId: number }>>([]);

  // Quick Field Log Form
  const [logType, setLogType] = useState<OfflineActionType>('feeding');
  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [locationId, setLocationId] = useState<number>(0);
  const [feedTypeId, setFeedTypeId] = useState<number>(0);
  const [batchId, setBatchId] = useState<string>('');
  const [quantity, setQuantity] = useState('25');
  const [mortality, setMortality] = useState('0');
  const [metricType, setMetricType] = useState('Eggs');
  const [obsNotes, setObsNotes] = useState('');

  useEffect(() => {
    if (!isOnline) return;
    void Promise.all([
      authFetch('/api/workforce').then((r) => r.ok && r.json()),
      authFetch('/api/feed').then((r) => r.ok && r.json()),
    ]).then(([wf, fd]) => {
      if (wf?.tasks) setTasks(wf.tasks);
      if (fd?.feedTypes) {
        setFeedTypes(fd.feedTypes);
        if (fd.feedTypes[0]) setFeedTypeId(fd.feedTypes[0].id);
      }
      if (fd?.batches) setBatches(fd.batches);
      if (fd?.locations) {
        setLocations(fd.locations);
        if (fd.locations[0]) setLocationId(fd.locations[0].id);
      }
    });
  }, [isOnline, session.activeCompany?.id]);

  // Automatic background synchronization when connectivity returns
  useEffect(() => {
    if (isOnline && queue.length > 0 && !syncing) {
      void handleSyncNow();
    }
  }, [isOnline]);

  const handleSyncNow = async () => {
    if (!isOnline || queue.length === 0) return;
    setSyncing(true);
    setSyncMsg(null);
    try {
      const result = await flushOfflineQueue();
      setQueue(result.remaining);
      setSyncMsg(`Synchronized ${result.syncedCount} queued field record(s) cleanly.`);
      const wfRes = await authFetch('/api/workforce');
      if (wfRes.ok) {
        const wf = await wfRes.json();
        setTasks(wf.tasks || []);
      }
    } catch {
      setSyncMsg('Sync paused; pending records preserved safely offline.');
    } finally {
      setSyncing(false);
    }
  };

  const handleQrLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    if (!isOnline) {
      setScanError('Offline Mode: QR code cached locally. Connect to fetch full medical history.');
      return;
    }
    const res = await authFetch(`/api/livestock/qr/${encodeURIComponent(qrInput.trim())}`);
    if (!res.ok) {
      setScanError('No matching animal or batch found.');
      setScanResult(null);
      return;
    }
    setScanResult(await res.json());
  };

  const submitFieldLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedBatch = batches.find((b) => String(b.id) === batchId);
    const payload =
      logType === 'feeding'
        ? { farmId, locationId, feedTypeId, batchId: batchId ? Number(batchId) : null, quantityKg: Number(quantity) }
        : logType === 'production'
          ? {
              farmId,
              locationId,
              batchId: batchId ? Number(batchId) : null,
              speciesId: selectedBatch?.speciesId || session.species[0]?.id || 1,
              metricType,
              quantity: Number(quantity),
              unit: metricType === 'Eggs' ? 'Eggs' : metricType === 'Milk' ? 'Liters' : 'kg',
              mortalityCount: Number(mortality || 0),
            }
          : { farmId, batchId: batchId ? Number(batchId) : null, observationNotes: obsNotes, severity: 'Moderate' };

    const label =
      logType === 'feeding'
        ? `Feed ${quantity} kg`
        : logType === 'production'
          ? `${metricType}: ${quantity} (Mort: ${mortality})`
          : `Health Note: ${obsNotes.slice(0, 32)}`;

    const queued = enqueueOfflineAction(logType, label, payload, session.user.email);
    setQueue(loadOfflineQueue());
    setObsNotes('');

    if (isOnline) {
      await handleSyncNow();
    } else {
      setSyncMsg(`Saved offline (${queued.clientTxId.slice(-6)}). Will auto-sync when online.`);
    }
    setTab('sync');
  };

  const handleCompleteTaskOfflineAware = async (t: FieldTask) => {
    const queued = enqueueOfflineAction(
      'task_complete',
      `Complete task: ${t.title}`,
      { taskId: t.id, notes: 'Submitted via Field Mode' },
      session.user.email,
    );
    setQueue(loadOfflineQueue());
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: 'Awaiting Approval' } : x)));
    if (isOnline) {
      await handleSyncNow();
    } else {
      setSyncMsg(`Task completion queued offline (${queued.clientTxId.slice(-6)}).`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Compact Sticky Field Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-base text-[#14532D] whitespace-nowrap">FARMA Field</span>
          <span className="text-slate-300">·</span>
          <span className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${isOnline ? 'text-emerald-700' : 'text-amber-700'}`}>
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSimulateOffline((v) => !v)}
            className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            {simulateOffline ? 'Go Online' : 'Test Offline'}
          </button>
          <button
            type="button"
            onClick={onExitFieldMode}
            className="min-h-[36px] px-3 rounded-lg bg-[#14532D] text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            Desktop View
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {syncMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {syncMsg}
          </div>
        )}

        {tab === 'home' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Pending Sync Queue</div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">{queue.length}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Open Field Tasks</div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {tasks.filter((t) => t.status === 'Pending' || t.status === 'In Progress').length}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('scan')}
                className="bg-[#14532D] text-white rounded-2xl p-4 text-left min-h-[84px] flex flex-col justify-between cursor-pointer"
              >
                <QrCode className="w-5 h-5" />
                <span className="text-sm font-semibold">Scan Animal / Batch QR</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('log')}
                className="bg-white border border-slate-200 text-slate-900 rounded-2xl p-4 text-left min-h-[84px] flex flex-col justify-between cursor-pointer"
              >
                <PlusCircle className="w-5 h-5 text-emerald-700" />
                <span className="text-sm font-semibold">Quick Field Entry</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'scan' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">QR &amp; RFID Animal Lookup</h2>
              <Camera className="w-5 h-5 text-emerald-700" />
            </div>
            <form onSubmit={handleQrLookup} className="flex gap-2">
              <input
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Scan or enter QR / Tag (e.g. ID-FH-1001)"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#14532D] text-white text-sm font-medium cursor-pointer"
              >
                Lookup
              </button>
            </form>
            {scanError && <div className="text-xs text-amber-800">{scanError}</div>}
            {scanResult && (
              <div className="border border-slate-200 rounded-xl p-4 flex items-center gap-4">
                <QrCodeSvg value={scanResult.record.qrCode} size={76} />
                <div>
                  <div className="font-mono text-xs text-emerald-800">{scanResult.record.qrCode}</div>
                  <div className="font-semibold text-base text-slate-900">{scanResult.record.name}</div>
                  <div className="mt-1"><StatusLabel status={scanResult.record.healthStatus} /></div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'log' && (
          <form onSubmit={submitFieldLog} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Offline-Ready Field Entry</h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'feeding', label: 'Feeding' },
                { id: 'production', label: 'Production / Mort.' },
                { id: 'health_observation', label: 'Health Obs.' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLogType(m.id as OfflineActionType)}
                  className={`min-h-[44px] rounded-xl text-xs font-medium border cursor-pointer ${
                    logType === m.id
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <select
                value={farmId}
                onChange={(e) => {
                  const nextFarm = Number(e.target.value);
                  setFarmId(nextFarm);
                  const firstLoc = locations.find((l) => l.farmId === nextFarm);
                  if (firstLoc) setLocationId(firstLoc.id);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 px-3"
              >
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={locationId} onChange={(e) => setLocationId(Number(e.target.value))} className="min-h-[44px] rounded-xl border border-slate-200 px-3">
                {locations.filter((l) => l.farmId === farmId).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="min-h-[44px] rounded-xl border border-slate-200 px-3 md:col-span-2">
                <option value="">Select Batch / Barn...</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.batchCode} · {b.name}</option>)}
              </select>

              {logType === 'feeding' && (
                <>
                  <select value={feedTypeId} onChange={(e) => setFeedTypeId(Number(e.target.value))} className="min-h-[44px] rounded-xl border border-slate-200 px-3">
                    {feedTypes.map((ft) => <option key={ft.id} value={ft.id}>{ft.name}</option>)}
                  </select>
                  <input required type="number" step="0.1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Feed Quantity (kg)" className="min-h-[44px] rounded-xl border border-slate-200 px-3" />
                </>
              )}

              {logType === 'production' && (
                <>
                  <select value={metricType} onChange={(e) => setMetricType(e.target.value)} className="min-h-[44px] rounded-xl border border-slate-200 px-3">
                    <option value="Eggs">Eggs</option>
                    <option value="Milk">Milk (Liters)</option>
                    <option value="Weight Gain">Weight Gain (kg)</option>
                  </select>
                  <input required type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Output Quantity" className="min-h-[44px] rounded-xl border border-slate-200 px-3" />
                  <input type="number" min="0" value={mortality} onChange={(e) => setMortality(e.target.value)} placeholder="Mortality Count" className="min-h-[44px] rounded-xl border border-slate-200 px-3 md:col-span-2" />
                </>
              )}

              {logType === 'health_observation' && (
                <textarea required rows={3} value={obsNotes} onChange={(e) => setObsNotes(e.target.value)} placeholder="Describe symptoms or barn observation for veterinarian..." className="rounded-xl border border-slate-200 p-3 md:col-span-2" />
              )}
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] cursor-pointer"
            >
              {isOnline ? 'Submit & Sync Now' : 'Queue Record Offline'}
            </button>
          </form>
        )}

        {tab === 'tasks' && (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {tasks.map((t) => (
              <div key={t.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{t.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{t.category} · Due {t.dueDate}</div>
                </div>
                {t.status === 'Pending' || t.status === 'In Progress' ? (
                  <button
                    type="button"
                    onClick={() => void handleCompleteTaskOfflineAware(t)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#14532D] text-white text-xs font-medium cursor-pointer shrink-0"
                  >
                    Complete
                  </button>
                ) : (
                  <StatusLabel status={t.status} />
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'sync' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Unsynchronized Offline Queue ({queue.length})</h2>
                <p className="text-xs text-slate-500">Idempotent `clientTxId` tokens prevent duplicate submissions on reconnect</p>
              </div>
              <button
                type="button"
                disabled={!isOnline || syncing || queue.length === 0}
                onClick={() => void handleSyncNow()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-4 text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync All</span>
              </button>
            </div>

            {queue.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 inline-flex flex-col items-center w-full gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-700" />
                <span>All field records are synchronized with PostgreSQL.</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {queue.map((item) => (
                  <div key={item.clientTxId} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{item.label}</div>
                      <div className="font-mono text-slate-500">
                        {item.clientTxId} · {new Date(item.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                    <StatusLabel status={item.status === 'failed' ? 'Pending Retry' : 'Unsynced Offline'} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Thumb Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'scan', label: 'Scan QR', icon: QrCode },
          { id: 'log', label: 'Quick Log', icon: PlusCircle },
          { id: 'tasks', label: 'Tasks', icon: ClipboardCheck },
          { id: 'sync', label: `Sync (${queue.length})`, icon: RefreshCw },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active ? 'text-[#14532D] font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
