import React, { useEffect, useState } from 'react';
import { Plus, Wheat, HeartHandshake } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCurrency, formatNumber } from '../lib/format';
import type { AnimalBatch, AnimalRecord, FarmLocation, SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface FeedType {
  id: number;
  name: string;
  category: string;
  proteinPct: number;
  energyKcal: number;
  unit: string;
  costPerKg: number;
  stockKg: number;
  minStockKg: number;
}

interface FeedFormulation {
  id: number;
  speciesId: number;
  name: string;
  targetStage: string;
  composition: Array<{ ingredient: string; pct: number }>;
  costPerKg: number;
}

interface FeedingRecord {
  id: number;
  farmId: number;
  locationId: number;
  animalId: number | null;
  batchId: number | null;
  feedTypeId: number;
  quantityKg: number;
  costAmount: number;
  feedingDate: string;
  recordedBy: string;
}

export const FeedView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [feedTypes, setFeedTypes] = useState<FeedType[]>([]);
  const [formulations, setFormulations] = useState<FeedFormulation[]>([]);
  const [records, setRecords] = useState<FeedingRecord[]>([]);
  const [batches, setBatches] = useState<AnimalBatch[]>([]);
  const [animals, setAnimals] = useState<AnimalRecord[]>([]);
  const [locations, setLocations] = useState<FarmLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'log' | 'type' | null>(null);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [locationId, setLocationId] = useState<number>(0);
  const [feedTypeId, setFeedTypeId] = useState<number>(0);
  const [targetType, setTargetType] = useState<'batch' | 'individual'>('batch');
  const [targetId, setTargetId] = useState<string>('');
  const [quantityKg, setQuantityKg] = useState('50');

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Concentrate');
  const [newProtein, setNewProtein] = useState('18');
  const [newCost, setNewCost] = useState('6000');
  const [newStock, setNewStock] = useState('2000');

  const currency = session.activeCompany?.currency || 'IDR';
  const canCreate = session.permissions.feed?.canCreate;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/feed');
      if (res.ok) {
        const json = await res.json();
        setFeedTypes(json.feedTypes || []);
        setFormulations(json.formulations || []);
        setRecords(json.feedingRecords || []);
        setBatches(json.batches || []);
        setAnimals(json.animals || []);
        setLocations(json.locations || []);
        if (json.locations?.length > 0 && !locationId) setLocationId(json.locations[0].id);
        if (json.feedTypes?.length > 0 && !feedTypeId) setFeedTypeId(json.feedTypes[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleLogFeeding = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/feed/logs', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        locationId,
        feedTypeId,
        animalId: targetType === 'individual' && targetId ? Number(targetId) : null,
        batchId: targetType === 'batch' && targetId ? Number(targetId) : null,
        quantityKg: Number(quantityKg),
      }),
    });
    if (res.ok) {
      setModal(null);
      void load();
    }
  };

  const handleCreateType = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/feed/types', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        category: newCategory,
        proteinPct: Number(newProtein),
        costPerKg: Number(newCost),
        stockKg: Number(newStock),
      }),
    });
    if (res.ok) {
      setModal(null);
      setNewName('');
      void load();
    }
  };

  const feedMap = new Map(feedTypes.map((f) => [f.id, f]));
  const speciesMap = new Map(session.species.map((s) => [s.id, s.name]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Feed &amp; Nutrition Management</h2>
          <p className="text-xs text-slate-500">Feed inventory, formulations, daily distribution logs &amp; cost per kg</p>
        </div>
        {canCreate && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setModal('type')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Feed Type</span>
            </button>
            <button
              type="button"
              onClick={() => setModal('log')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <Wheat className="w-3.5 h-3.5" />
              <span>Record Feeding</span>
            </button>
          </div>
        )}
      </div>

      {/* Feed Stock Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-900">
          Feed Types &amp; Warehouse Balances
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Feed Name</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium text-right">Protein %</th>
                <th className="py-2.5 px-4 font-medium text-right">Cost / kg</th>
                <th className="py-2.5 px-4 font-medium text-right">Current Stock</th>
                <th className="py-2.5 px-4 font-medium">Threshold Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feedTypes.map((f) => {
                const isLow = f.stockKg <= f.minStockKg;
                return (
                  <tr key={f.id} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{f.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{f.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{f.proteinPct}%</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                      {formatCurrency(f.costPerKg, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumber(f.stockKg)} {f.unit}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusLabel status={isLow ? 'Warning: Below Min' : 'Healthy'} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Formulations & Distribution History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Species Feed Formulations</h3>
          <div className="divide-y divide-slate-100">
            {formulations.map((form) => (
              <div key={form.id} className="py-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-900">{form.name}</span>
                  <span className="font-mono text-xs text-emerald-800">{formatCurrency(form.costPerKg, currency)}/kg</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {speciesMap.get(form.speciesId) || 'General'} · {form.targetStage}
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
                  {form.composition.map((c, idx) => (
                    <span key={idx} className="font-mono">
                      {c.ingredient} ({c.pct}%)
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Recent Daily Feeding Logs</h3>
          <div className="divide-y divide-slate-100">
            {records.slice(0, 8).map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-slate-900">{feedMap.get(r.feedTypeId)?.name || 'Feed'}</div>
                  <div className="text-slate-500">
                    {r.feedingDate} · Recorded by {r.recordedBy}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-900">{formatNumber(r.quantityKg)} kg</div>
                  <div className="text-slate-500">{formatCurrency(r.costAmount, currency)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {modal === 'log' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleLogFeeding} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Record Daily Feeding</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={locationId} onChange={(e) => setLocationId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {locations.filter((l) => l.farmId === farmId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <select value={feedTypeId} onChange={(e) => setFeedTypeId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {feedTypes.map((ft) => <option key={ft.id} value={ft.id}>{ft.name} ({ft.stockKg} kg avail)</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={targetType} onChange={(e) => { setTargetType(e.target.value as 'batch' | 'individual'); setTargetId(''); }} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="batch">Batch / Flock</option>
                  <option value="individual">Individual Animal</option>
                </select>
                <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="">General Barn</option>
                  {targetType === 'batch'
                    ? batches.map((b) => <option key={b.id} value={b.id}>{b.batchCode} · {b.name}</option>)
                    : animals.map((a) => <option key={a.id} value={a.id}>{a.tagCode} · {a.name}</option>)}
                </select>
              </div>
              <input required type="number" step="0.1" min="0.1" value={quantityKg} onChange={(e) => setQuantityKg(e.target.value)} placeholder="Quantity (kg)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save &amp; Deduct Stock</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'type' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateType} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Add Feed Type</h3>
            <div className="space-y-3 text-sm">
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Feed Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Category (Concentrate, Pellet...)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <div className="grid grid-cols-3 gap-2">
                <input required type="number" step="0.1" value={newProtein} onChange={(e) => setNewProtein(e.target.value)} placeholder="Protein %" className="rounded-lg border border-slate-200 px-3 py-2" />
                <input required type="number" value={newCost} onChange={(e) => setNewCost(e.target.value)} placeholder="Cost/kg" className="rounded-lg border border-slate-200 px-3 py-2" />
                <input required type="number" value={newStock} onChange={(e) => setNewStock(e.target.value)} placeholder="Init kg" className="rounded-lg border border-slate-200 px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Feed Type</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface BreedingRecord {
  id: number;
  farmId: number;
  damId: number;
  sireId: number | null;
  speciesId: number;
  method: string;
  matingDate: string;
  pregnancyStatus: string;
  examDate: string | null;
  expectedBirthDate: string | null;
  actualBirthDate: string | null;
  offspringCount: number;
  weaningDate: string | null;
  notes: string;
}

export const BreedingView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [records, setRecords] = useState<BreedingRecord[]>([]);
  const [animals, setAnimals] = useState<AnimalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [damId, setDamId] = useState<number>(0);
  const [sireId, setSireId] = useState<string>('');
  const [method, setMethod] = useState('Artificial Insemination');
  const [matingDate, setMatingDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedBirthDate, setExpectedBirthDate] = useState('');
  const [notes, setNotes] = useState('');

  const canCreate = session.permissions.breeding?.canCreate;
  const canEdit = session.permissions.breeding?.canEdit;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/breeding');
      if (res.ok) {
        const json = await res.json();
        setRecords(json.records || []);
        setAnimals(json.animals || []);
        const females = (json.animals || []).filter((a: AnimalRecord) => a.gender === 'Female');
        if (females.length > 0 && !damId) setDamId(females[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const dam = animals.find((a) => a.id === damId);
    if (!dam) return;
    const res = await authFetch('/api/breeding', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        damId,
        sireId: sireId ? Number(sireId) : null,
        speciesId: dam.speciesId,
        method,
        matingDate,
        expectedBirthDate: expectedBirthDate || null,
        notes,
      }),
    });
    if (res.ok) {
      setShowModal(false);
      setNotes('');
      void load();
    }
  };

  const updateStatus = async (id: number, pregnancyStatus: string) => {
    const payload: Record<string, unknown> = { pregnancyStatus };
    if (pregnancyStatus === 'Confirmed Pregnant') {
      payload.examDate = new Date().toISOString().slice(0, 10);
    } else if (pregnancyStatus === 'Delivered') {
      payload.actualBirthDate = new Date().toISOString().slice(0, 10);
      payload.offspringCount = 1;
    }
    await authFetch(`/api/breeding/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    void load();
  };

  const animalMap = new Map(animals.map((a) => [a.id, a]));
  const speciesMap = new Map(session.species.map((s) => [s.id, s.name]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Breeding &amp; Reproduction</h2>
          <p className="text-xs text-slate-500">Mating, AI tracking, pregnancy confirmations, expected birth dates &amp; parentage</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Mating / AI</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Dam (Mother)</th>
                <th className="py-2.5 px-4 font-medium">Sire / Method</th>
                <th className="py-2.5 px-4 font-medium">Mating Date</th>
                <th className="py-2.5 px-4 font-medium">Expected / Actual Birth</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => {
                const dam = animalMap.get(r.damId);
                const sire = r.sireId ? animalMap.get(r.sireId) : null;
                return (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{dam ? `${dam.tagCode} · ${dam.name}` : `Dam #${r.damId}`}</div>
                      <div className="text-xs text-slate-500">{speciesMap.get(r.speciesId)}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      <div>{sire ? `${sire.tagCode} · ${sire.name}` : 'AI Straw / Stud'}</div>
                      <div className="text-slate-500">{r.method}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{r.matingDate}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {r.actualBirthDate ? `Born ${r.actualBirthDate} (${r.offspringCount} offspring)` : r.expectedBirthDate || 'TBD'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={r.pregnancyStatus} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {canEdit && r.pregnancyStatus === 'Pending Check' && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(r.id, 'Confirmed Pregnant')}
                          className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                        >
                          Confirm Pregnant
                        </button>
                      )}
                      {canEdit && r.pregnancyStatus === 'Confirmed Pregnant' && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(r.id, 'Delivered')}
                          className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                        >
                          Record Birth
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-emerald-700" />
              <span>New Breeding Record</span>
            </h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <div>
                <label className="text-xs text-slate-500">Dam (Female)</label>
                <select value={damId} onChange={(e) => setDamId(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  {animals.filter((a) => a.gender === 'Female').map((a) => (
                    <option key={a.id} value={a.id}>{a.tagCode} · {a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">Sire (Optional for AI)</label>
                <select value={sireId} onChange={(e) => setSireId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="">External AI Semen Straw</option>
                  {animals.filter((a) => a.gender === 'Male').map((a) => (
                    <option key={a.id} value={a.id}>{a.tagCode} · {a.name}</option>
                  ))}
                </select>
              </div>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="Artificial Insemination">Artificial Insemination</option>
                <option value="Natural Mating">Natural Mating</option>
              </select>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">Mating Date</label>
                  <input type="date" required value={matingDate} onChange={(e) => setMatingDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                </div>
                <div>
                  <label className="text-xs text-slate-500">Expected Birth</label>
                  <input type="date" value={expectedBirthDate} onChange={(e) => setExpectedBirthDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                </div>
              </div>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes / Semen Straw ID" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Record</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
