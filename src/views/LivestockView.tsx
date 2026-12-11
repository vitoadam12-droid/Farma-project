import React, { useEffect, useState } from 'react';
import { QrCode, Search, Plus, ArrowRightLeft, Scale, Layers } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatNumber } from '../lib/format';
import type { AnimalBatch, AnimalRecord, Breed, Farm, FarmLocation, SessionPayload, Species } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';
import { QrCodeSvg } from '../components/QrCodeSvg';

interface LivestockListResponse {
  items: Array<AnimalRecord | AnimalBatch>;
  total: number;
  page: number;
  pageSize: number;
  species: Species[];
  breeds: Breed[];
  locations: FarmLocation[];
  farms: Farm[];
}

interface QrLookupDetail {
  type: 'individual' | 'batch';
  record: AnimalRecord | AnimalBatch;
  weights: Array<{ id: number; weightKg: number; recordedDate: string; recordedBy: string; notes: string }>;
  health: Array<{ id: number; recordType: string; recordedDate: string; medicationName: string; observationNotes: string; status: string }>;
  transfers: Array<{ id: number; transferDate: string; reason: string; transferredBy: string }>;
  productions: Array<{ id: number; metricType: string; quantity: number; unit: string; recordedDate: string }>;
}

export const LivestockView: React.FC<{ session: SessionPayload; selectedFarmId: number | null }> = ({
  session,
  selectedFarmId,
}) => {
  const [mode, setMode] = useState<'individual' | 'batch'>('individual');
  const [speciesFilter, setSpeciesFilter] = useState<string>('');
  const [healthFilter, setHealthFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LivestockListResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<QrLookupDetail | null>(null);
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [modal, setModal] = useState<'register' | 'bulk' | 'qr' | 'transfer' | 'weight' | null>(null);

  // Registration state (dynamically adapts to species.moduleConfig.fields!)
  const [regSpeciesId, setRegSpeciesId] = useState<number>(session.species[0]?.id || 1);
  const [regBreedId, setRegBreedId] = useState<string>('');
  const [regFarmId, setRegFarmId] = useState<number>(selectedFarmId || session.farms[0]?.id || 1);
  const [regLocationId, setRegLocationId] = useState<number>(0);
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [regGender, setRegGender] = useState('Female');
  const [regWeight, setRegWeight] = useState('45');
  const [regPopulation, setRegPopulation] = useState('1000');
  const [regCycle, setRegCycle] = useState('Cycle 2026-Q4');
  const [regDynamicAttrs, setRegDynamicAttrs] = useState<Record<string, string>>({});

  // Bulk
  const [bulkPrefix, setBulkPrefix] = useState('GT-NEW');
  const [bulkCount, setBulkCount] = useState('5');

  // Transfer & Weight
  const [transferFarmId, setTransferFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [transferLocId, setTransferLocId] = useState<number>(0);
  const [transferReason, setTransferReason] = useState('');
  const [weightVal, setWeightVal] = useState('');

  const canCreate = session.permissions.livestock?.canCreate;
  const canEdit = session.permissions.livestock?.canEdit;

  const loadList = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ mode, page: String(page), pageSize: '15' });
      if (selectedFarmId) params.set('farmId', String(selectedFarmId));
      if (speciesFilter) params.set('speciesId', speciesFilter);
      if (healthFilter) params.set('healthStatus', healthFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await authFetch(`/api/livestock?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as LivestockListResponse;
        setData(json);
        if (json.locations.length > 0 && !regLocationId) {
          setRegLocationId(json.locations[0].id);
          setTransferLocId(json.locations[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, [mode, page, speciesFilter, healthFilter, search, selectedFarmId, session.activeCompany?.id]);

  const openDetailByQr = async (code: string) => {
    setQrError(null);
    const res = await authFetch(`/api/livestock/qr/${encodeURIComponent(code.trim())}`);
    if (!res.ok) {
      setQrError('No animal or batch found matching that QR / Tag code.');
      return;
    }
    const json = (await res.json()) as QrLookupDetail;
    setDetail(json);
    if (modal === 'qr') setModal(null);
  };

  const activeRegSpecies = (data?.species || session.species).find((s) => s.id === regSpeciesId);
  const availableBreeds = (data?.breeds || session.breeds).filter((b) => b.speciesId === regSpeciesId);
  const availableLocations = (data?.locations || []).filter((l) => l.farmId === regFarmId);

  const handleOpenRegister = () => {
    const filtered = (data?.species || session.species).filter((s) =>
      mode === 'individual' ? s.managementMode === 'Individual' : s.managementMode === 'Group',
    );
    if (filtered.length > 0) setRegSpeciesId(filtered[0].id);
    setRegDynamicAttrs({});
    setModal('register');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = mode === 'individual' ? '/api/livestock/individual' : '/api/livestock/batch';
    const payload =
      mode === 'individual'
        ? {
            farmId: regFarmId,
            locationId: regLocationId || availableLocations[0]?.id,
            speciesId: regSpeciesId,
            breedId: regBreedId ? Number(regBreedId) : null,
            tagCode: regCode,
            name: regName,
            gender: regGender,
            initialWeightKg: Number(regWeight),
            currentWeightKg: Number(regWeight),
            speciesAttributes: regDynamicAttrs,
          }
        : {
            farmId: regFarmId,
            locationId: regLocationId || availableLocations[0]?.id,
            speciesId: regSpeciesId,
            breedId: regBreedId ? Number(regBreedId) : null,
            batchCode: regCode,
            name: regName,
            initialPopulation: Number(regPopulation),
            averageWeightKg: Number(regWeight),
            productionCycle: regCycle,
            speciesAttributes: regDynamicAttrs,
          };

    const res = await authFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
    if (res.ok) {
      setModal(null);
      setRegCode('');
      setRegName('');
      void loadList();
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/livestock/bulk-individual', {
      method: 'POST',
      body: JSON.stringify({
        farmId: regFarmId,
        locationId: regLocationId || availableLocations[0]?.id,
        speciesId: regSpeciesId,
        prefix: bulkPrefix,
        count: Number(bulkCount),
        gender: regGender,
        startWeightKg: Number(regWeight),
      }),
    });
    if (res.ok) {
      setModal(null);
      void loadList();
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const res = await authFetch('/api/livestock/transfer', {
      method: 'POST',
      body: JSON.stringify({
        animalId: detail.type === 'individual' ? detail.record.id : undefined,
        batchId: detail.type === 'batch' ? detail.record.id : undefined,
        toFarmId: transferFarmId,
        toLocationId: transferLocId,
        reason: transferReason,
      }),
    });
    if (res.ok) {
      setModal(null);
      setTransferReason('');
      void openDetailByQr(detail.record.qrCode);
      void loadList();
    }
  };

  const handleWeightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const res = await authFetch('/api/livestock/weight', {
      method: 'POST',
      body: JSON.stringify({
        animalId: detail.type === 'individual' ? detail.record.id : undefined,
        batchId: detail.type === 'batch' ? detail.record.id : undefined,
        weightKg: Number(weightVal),
      }),
    });
    if (res.ok) {
      setModal(null);
      setWeightVal('');
      void openDetailByQr(detail.record.qrCode);
      void loadList();
    }
  };

  const speciesMap = new Map((data?.species || session.species).map((s) => [s.id, s]));
  const locationMap = new Map((data?.locations || []).map((l) => [l.id, l]));

  return (
    <div className="space-y-5">
      {/* Toolbar: Segmented Mode Switch + Filters + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('individual');
              setPage(1);
              setSpeciesFilter('');
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'individual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Individual Animals (Cattle, Goat, Sheep, Horse, Rabbit)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('batch');
              setPage(1);
              setSpeciesFilter('');
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'batch' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Group &amp; Batch Flocks (Poultry, Duck, Pig, Aquaculture)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setQrError(null);
              setModal('qr');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-700" />
            <span>QR / Tag Lookup</span>
          </button>
          {canCreate && mode === 'individual' && (
            <button
              type="button"
              onClick={() => setModal('bulk')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Bulk Register</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={handleOpenRegister}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{mode === 'individual' ? 'Register Animal' : 'Register Batch'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by tag, batch code, QR, RFID, or name..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
          />
        </div>
        <select
          value={speciesFilter}
          onChange={(e) => {
            setSpeciesFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700"
        >
          <option value="">All Species</option>
          {(data?.species || session.species)
            .filter((s) => (mode === 'individual' ? s.managementMode === 'Individual' : s.managementMode === 'Group'))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <select
          value={healthFilter}
          onChange={(e) => {
            setHealthFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700"
        >
          <option value="">All Health Statuses</option>
          <option value="Healthy">Healthy</option>
          <option value="Observation">Observation</option>
          <option value="Under Treatment">Under Treatment</option>
          <option value="Quarantine">Quarantine</option>
        </select>
      </div>

      {/* Main Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading livestock registry...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No livestock records match your current filters.</p>
            <p className="text-xs text-slate-500 mt-1">Clear filters or register a new animal/batch.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{mode === 'individual' ? 'Tag / QR' : 'Batch Code'}</th>
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Species</th>
                  <th className="py-2.5 px-4 font-medium">Location</th>
                  <th className="py-2.5 px-4 font-medium text-right">
                    {mode === 'individual' ? 'Weight (kg)' : 'Current Pop.'}
                  </th>
                  <th className="py-2.5 px-4 font-medium">Health Status</th>
                  <th className="py-2.5 px-4 font-medium">Lifecycle / Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => {
                  const sp = speciesMap.get(item.speciesId);
                  const loc = locationMap.get(item.locationId);
                  const isInd = mode === 'individual';
                  const ind = item as AnimalRecord;
                  const bat = item as AnimalBatch;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => void openDetailByQr(item.qrCode)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-emerald-900 font-medium">
                        {isInd ? ind.tagCode : bat.batchCode}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{item.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{sp?.name || '-'}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{loc?.name || '-'}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {isInd ? `${ind.currentWeightKg} kg` : formatNumber(bat.currentPopulation)}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusLabel status={item.healthStatus} />
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {isInd ? `${ind.gender} · ${ind.productionStatus}` : `${bat.cycleStage} · ${bat.averageWeightKg} kg avg`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && data.total > data.pageSize && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Page {data.page} · {data.total} total records
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page * data.pageSize >= data.total}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Animal / Batch Detail Drawer with QR Tag & Species-Specific Module Panel */}
      {detail && (
        <div className="fixed inset-0 z-40 bg-black/40 flex justify-end">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 border-l border-slate-200 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                <QrCodeSvg value={detail.record.qrCode} size={84} />
                <div>
                  <div className="text-xs font-mono text-emerald-800">{detail.record.qrCode}</div>
                  <h3 className="text-xl font-bold text-slate-900 mt-0.5">{detail.record.name}</h3>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                    <span>{speciesMap.get(detail.record.speciesId)?.name}</span>
                    <span>·</span>
                    <StatusLabel status={detail.record.healthStatus} />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1 border border-slate-200 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>

            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setModal('weight')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Log Weight</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModal('transfer')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Transfer Location</span>
                </button>
              </div>
            )}

            {/* Species-Specific Module Attributes (never shows irrelevant fields) */}
            <div className="border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Species-Specific Profile ({speciesMap.get(detail.record.speciesId)?.name})
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {detail.type === 'batch' && (
                  <>
                    <div>
                      <span className="text-slate-500">Initial / Current Pop:</span>
                      <div className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber((detail.record as AnimalBatch).initialPopulation)} /{' '}
                        {formatNumber((detail.record as AnimalBatch).currentPopulation)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Mortality Count:</span>
                      <div className="font-mono tabular-nums font-semibold text-red-700">
                        {formatNumber((detail.record as AnimalBatch).mortalityCount)}
                      </div>
                    </div>
                  </>
                )}
                {Object.entries(detail.record.speciesAttributes || {}).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-slate-500">{k}:</span>
                    <div className="font-mono font-semibold text-slate-900">{String(v)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Weight History */}
            {detail.weights.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Weight History</h4>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {detail.weights.map((w) => (
                    <div key={w.id} className="px-3.5 py-2 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-600">{w.recordedDate} · {w.notes}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">{w.weightKg} kg</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Health & Treatment History */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Health &amp; Veterinary History</h4>
              {detail.health.length === 0 ? (
                <p className="text-xs text-slate-500">No medical treatments recorded.</p>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {detail.health.map((h) => (
                    <div key={h.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{h.recordType} · {h.medicationName || 'Exam'}</span>
                        <span className="font-mono text-slate-500">{h.recordedDate}</span>
                      </div>
                      <p className="text-slate-600">{h.observationNotes}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Transfer History */}
            {detail.transfers.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Location Transfer Trail</h4>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {detail.transfers.map((tr) => (
                    <div key={tr.id} className="px-3.5 py-2 text-xs flex justify-between">
                      <span className="text-slate-700">{tr.reason}</span>
                      <span className="font-mono text-slate-500">{tr.transferDate}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Register Modal */}
      {modal === 'register' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRegisterSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-semibold text-slate-900">
              {mode === 'individual' ? 'Register Individual Animal' : 'Register Group / Production Batch'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="text-xs text-slate-500">Species</label>
                <select
                  value={regSpeciesId}
                  onChange={(e) => {
                    setRegSpeciesId(Number(e.target.value));
                    setRegBreedId('');
                    setRegDynamicAttrs({});
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {(data?.species || session.species)
                    .filter((s) => (mode === 'individual' ? s.managementMode === 'Individual' : s.managementMode === 'Group'))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">Breed</label>
                <select value={regBreedId} onChange={(e) => setRegBreedId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="">Standard / Mixed</option>
                  {availableBreeds.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">Farm Location</label>
                <select value={regFarmId} onChange={(e) => setRegFarmId(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  {(data?.farms || session.farms).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">Barn / Pen / Pond</label>
                <select value={regLocationId} onChange={(e) => setRegLocationId(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  {availableLocations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">{mode === 'individual' ? 'Tag Code' : 'Batch Code'}</label>
                <input required value={regCode} onChange={(e) => setRegCode(e.target.value)} placeholder={mode === 'individual' ? 'ID-FH-1099' : 'BAT-2612-01'} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Name</label>
                <input required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Display name" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              {mode === 'individual' ? (
                <div>
                  <label className="text-xs text-slate-500">Gender</label>
                  <select value={regGender} onChange={(e) => setRegGender(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-xs text-slate-500">Initial Population</label>
                  <input required type="number" value={regPopulation} onChange={(e) => setRegPopulation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                </div>
              )}
              <div>
                <label className="text-xs text-slate-500">{mode === 'individual' ? 'Current Weight (kg)' : 'Avg Weight (kg)'}</label>
                <input required type="number" step="0.01" value={regWeight} onChange={(e) => setRegWeight(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              {mode === 'batch' && (
                <div className="col-span-2">
                  <label className="text-xs text-slate-500">Production Cycle</label>
                  <input required value={regCycle} onChange={(e) => setRegCycle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                </div>
              )}
            </div>

            {/* Dynamic Species-Specific Fields */}
            {activeRegSpecies?.moduleConfig?.fields && activeRegSpecies.moduleConfig.fields.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  {activeRegSpecies.name} Specific Attributes
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {activeRegSpecies.moduleConfig.fields.map((f) => (
                    <div key={f.key}>
                      <label className="text-xs text-slate-500">{f.label}</label>
                      <input
                        type={f.type === 'number' ? 'number' : 'text'}
                        step="0.01"
                        value={regDynamicAttrs[f.key] || ''}
                        onChange={(e) => setRegDynamicAttrs((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save &amp; Generate QR</button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Registration Modal */}
      {modal === 'bulk' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleBulkSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Bulk Register Individual Animals</h3>
            <div className="space-y-3 text-sm">
              <select value={regSpeciesId} onChange={(e) => setRegSpeciesId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {(data?.species || session.species).filter((s) => s.managementMode === 'Individual').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input required value={bulkPrefix} onChange={(e) => setBulkPrefix(e.target.value)} placeholder="Tag Prefix" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
                <input required type="number" min="1" max="50" value={bulkCount} onChange={(e) => setBulkCount(e.target.value)} placeholder="Count (1-50)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <input required type="number" step="0.1" value={regWeight} onChange={(e) => setRegWeight(e.target.value)} placeholder="Starting Weight (kg)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Create Records</button>
            </div>
          </form>
        </div>
      )}

      {/* QR Lookup Modal */}
      {modal === 'qr' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">QR / RFID / Tag Lookup</h3>
            <p className="text-xs text-slate-500">Enter an animal tag (`ID-FH-1001`), batch code (`BAT-BRL-2611`), or full QR payload.</p>
            <input
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="e.g. FARMA-IND-ID-FH-1001 or ID-FH-1001"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
            />
            {qrError && <div className="text-xs text-red-700">{qrError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Close</button>
              <button type="button" onClick={() => void openDetailByQr(qrInput)} className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Find Record</button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {modal === 'transfer' && detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleTransferSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Transfer {detail.record.name}</h3>
            <div className="space-y-3 text-sm">
              <select value={transferFarmId} onChange={(e) => setTransferFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {(data?.farms || session.farms).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={transferLocId} onChange={(e) => setTransferLocId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {(data?.locations || []).filter((l) => l.farmId === transferFarmId).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              <input required value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder="Transfer reason (e.g. Move to quarantine / finisher)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Confirm Transfer</button>
            </div>
          </form>
        </div>
      )}

      {/* Weight Modal */}
      {modal === 'weight' && detail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleWeightSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Record Weight Sample</h3>
            <input required type="number" step="0.01" value={weightVal} onChange={(e) => setWeightVal(e.target.value)} placeholder="New weight (kg)" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Weight</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
