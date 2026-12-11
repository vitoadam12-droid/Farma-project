import React, { useEffect, useState } from 'react';
import { Building2, MapPin, Plus, ArrowRightLeft } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatNumber } from '../lib/format';
import type { Farm, FarmLocation, FarmUnit, SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface HierarchyResponse {
  farms: Farm[];
  units: FarmUnit[];
  locations: FarmLocation[];
  transfers: Array<{
    id: number;
    animalId: number | null;
    batchId: number | null;
    fromFarmId: number;
    toFarmId: number;
    quantity: number;
    reason: string;
    transferredBy: string;
    transferDate: string;
  }>;
}

export const FarmLocationsView: React.FC<{ session: SessionPayload; onRefreshSession: () => void }> = ({
  session,
  onRefreshSession,
}) => {
  const [data, setData] = useState<HierarchyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'farm' | 'unit' | 'location' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [farmName, setFarmName] = useState('');
  const [farmCode, setFarmCode] = useState('');
  const [farmRegion, setFarmRegion] = useState('');
  const [farmType, setFarmType] = useState('Multi-Species');
  const [farmArea, setFarmArea] = useState('50');
  const [farmManager, setFarmManager] = useState('');

  const [selectedFarmId, setSelectedFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [unitName, setUnitName] = useState('');
  const [unitType, setUnitType] = useState('Ruminant Sector');
  const [supervisorName, setSupervisorName] = useState('');

  const [selectedUnitId, setSelectedUnitId] = useState<number>(0);
  const [locName, setLocName] = useState('');
  const [locCode, setLocCode] = useState('');
  const [locType, setLocType] = useState('Barn');
  const [speciesFocus, setSpeciesFocus] = useState('Dairy Cattle');
  const [capacity, setCapacity] = useState('120');

  const canCreate = session.permissions.farms?.canCreate;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/farms/hierarchy');
      if (!res.ok) throw new Error('Failed to load farm hierarchy');
      const json = (await res.json()) as HierarchyResponse;
      setData(json);
      if (json.farms.length > 0 && !selectedFarmId) setSelectedFarmId(json.farms[0].id);
      if (json.units.length > 0 && !selectedUnitId) setSelectedUnitId(json.units[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error loading farms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleCreateFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await authFetch('/api/farms', {
      method: 'POST',
      body: JSON.stringify({
        name: farmName,
        code: farmCode,
        region: farmRegion,
        farmType,
        totalAreaHa: Number(farmArea),
        managerName: farmManager,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || 'Could not add farm');
      return;
    }
    setModal(null);
    setFarmName('');
    setFarmCode('');
    setFarmRegion('');
    onRefreshSession();
    void load();
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/farm-units', {
      method: 'POST',
      body: JSON.stringify({
        farmId: selectedFarmId,
        name: unitName,
        unitType,
        supervisorName,
        capacity: 200,
      }),
    });
    if (res.ok) {
      setModal(null);
      setUnitName('');
      void load();
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const unit = data?.units.find((u) => u.id === selectedUnitId) || data?.units[0];
    if (!unit) return;
    const res = await authFetch('/api/locations', {
      method: 'POST',
      body: JSON.stringify({
        farmId: unit.farmId,
        farmUnitId: unit.id,
        name: locName,
        code: locCode,
        locationType: locType,
        speciesFocus,
        capacity: Number(capacity),
      }),
    });
    if (res.ok) {
      setModal(null);
      setLocName('');
      setLocCode('');
      void load();
    }
  };

  if (loading || !data) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {session.activeCompany?.name} · Operational Hierarchy
          </h2>
          <p className="text-xs text-slate-500">
            Company → Farm Locations → Farm Units → Barns, Pens, Ponds &amp; Houses
          </p>
        </div>

        {canCreate && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal('farm')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Farm</span>
            </button>
            <button
              type="button"
              onClick={() => setModal('unit')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Unit</span>
            </button>
            <button
              type="button"
              onClick={() => setModal('location')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Barn / Pond</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{error}</div>
      )}

      {/* Farms Grid */}
      <div className="space-y-4">
        {data.farms.map((farm) => {
          const units = data.units.filter((u) => u.farmId === farm.id);
          const locs = data.locations.filter((l) => l.farmId === farm.id);
          return (
            <div key={farm.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{farm.name}</span>
                      <span className="font-mono text-xs text-slate-500">{farm.code}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {farm.region} · {farm.farmType} · {farm.totalAreaHa} Ha · Manager: {farm.managerName}
                    </div>
                  </div>
                </div>
                <StatusLabel status={farm.status} />
              </div>

              <div className="p-5">
                <div className="text-xs font-medium text-slate-500 mb-3">
                  Units ({units.length}) &amp; Production Housing ({locs.length})
                </div>
                {locs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">No barns, pens, or ponds assigned to this farm yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Code</th>
                          <th className="py-2 pr-4 font-medium">Barn / Pen / Pond</th>
                          <th className="py-2 pr-4 font-medium">Unit &amp; Supervisor</th>
                          <th className="py-2 pr-4 font-medium">Species Focus</th>
                          <th className="py-2 pr-4 font-medium text-right">Occupancy / Capacity</th>
                          <th className="py-2 pl-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {locs.map((loc) => {
                          const unit = units.find((u) => u.id === loc.farmUnitId);
                          return (
                            <tr key={loc.id} className="hover:bg-slate-50/50">
                              <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{loc.code}</td>
                              <td className="py-2.5 pr-4 font-medium text-slate-900">
                                <span className="inline-flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                                  {loc.name}
                                </span>
                                <span className="ml-2 text-xs text-slate-400">({loc.locationType})</span>
                              </td>
                              <td className="py-2.5 pr-4 text-xs text-slate-600">
                                {unit ? `${unit.name} · ${unit.supervisorName}` : '-'}
                              </td>
                              <td className="py-2.5 pr-4 text-xs text-slate-700">{loc.speciesFocus}</td>
                              <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-800">
                                {formatNumber(loc.currentOccupancy)} / {formatNumber(loc.capacity)}
                              </td>
                              <td className="py-2.5 pl-4">
                                <StatusLabel status={loc.status} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Inter-Location Transfers */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4 text-emerald-700" />
          <h3 className="text-sm font-semibold text-slate-900">Recent Livestock Transfer History</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {data.transfers.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No inter-location transfers recorded yet.</p>
          ) : (
            data.transfers.map((tr) => (
              <div key={tr.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-medium text-slate-900">
                    {tr.animalId ? `Animal #${tr.animalId}` : `Batch #${tr.batchId}`}
                  </span>
                  <span className="text-slate-500"> · {tr.reason}</span>
                </div>
                <div className="font-mono text-slate-500">
                  {tr.transferDate} · {tr.transferredBy}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modals */}
      {modal === 'farm' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateFarm} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Register Farm Location</h3>
            <div className="space-y-3 text-sm">
              <input required value={farmName} onChange={(e) => setFarmName(e.target.value)} placeholder="Farm Name (e.g. Lembang Dairy Estate)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <div className="grid grid-cols-2 gap-3">
                <input required value={farmCode} onChange={(e) => setFarmCode(e.target.value)} placeholder="Code (FRM-LMB)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
                <input required value={farmArea} onChange={(e) => setFarmArea(e.target.value)} type="number" placeholder="Area (Ha)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <input required value={farmRegion} onChange={(e) => setFarmRegion(e.target.value)} placeholder="Region (e.g. Bandung, West Java)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={farmType} onChange={(e) => setFarmType(e.target.value)} placeholder="Farm Type" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={farmManager} onChange={(e) => setFarmManager(e.target.value)} placeholder="Assigned Farm Manager" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Farm</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'unit' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateUnit} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Add Farm Unit</h3>
            <div className="space-y-3 text-sm">
              <select value={selectedFarmId} onChange={(e) => setSelectedFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {data.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <input required value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Unit Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={unitType} onChange={(e) => setUnitType(e.target.value)} placeholder="Unit Type (e.g. Broiler Wing)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={supervisorName} onChange={(e) => setSupervisorName(e.target.value)} placeholder="Assigned Supervisor" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Unit</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'location' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateLocation} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Add Barn / Pen / Pond / House</h3>
            <div className="space-y-3 text-sm">
              <select value={selectedUnitId} onChange={(e) => setSelectedUnitId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {data.units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.unitType})</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input required value={locName} onChange={(e) => setLocName(e.target.value)} placeholder="Name (e.g. Barn B2)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
                <input required value={locCode} onChange={(e) => setLocCode(e.target.value)} placeholder="Code (PNG-B2)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select value={locType} onChange={(e) => setLocType(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Barn">Barn</option>
                  <option value="Pen">Pen</option>
                  <option value="House">Poultry House</option>
                  <option value="Pond">Aquaculture Pond</option>
                  <option value="Pasture">Pasture</option>
                </select>
                <input required value={capacity} onChange={(e) => setCapacity(e.target.value)} type="number" placeholder="Capacity" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <input required value={speciesFocus} onChange={(e) => setSpeciesFocus(e.target.value)} placeholder="Species Focus" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Location</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
