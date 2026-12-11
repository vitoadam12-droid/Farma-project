import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCurrency, formatNumber } from '../lib/format';
import type { SessionPayload } from '../types/farma';

interface AnalyticsPayload {
  periodDays: number;
  kpis: {
    fcr: number;
    avgAdgKg: number;
    mortalityRatePct: number;
    layerProductionRatePct: number;
    totalFeedKg: number;
    totalFeedCost: number;
    totalWeightGainKg: number;
    totalEggs: number;
    totalMilkLiters: number;
  };
  records: Array<{
    id: number;
    speciesId: number;
    metricType: string;
    quantity: number;
    unit: string;
    qualityGrade: string;
    mortalityCount: number;
    recordedDate: string;
    recordedBy: string;
  }>;
}

export const AnalyticsView: React.FC<{ session: SessionPayload; selectedFarmId: number | null }> = ({
  session,
  selectedFarmId,
}) => {
  const [periodDays, setPeriodDays] = useState(30);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(selectedFarmId || session.farms[0]?.id || 1);
  const [speciesId, setSpeciesId] = useState<number>(session.species[0]?.id || 1);
  const [metricType, setMetricType] = useState('Milk');
  const [quantity, setQuantity] = useState('150');
  const [unit, setUnit] = useState('Liters');
  const [mortalityCount, setMortalityCount] = useState('0');

  const currency = session.activeCompany?.currency || 'IDR';

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ periodDays: String(periodDays) });
      if (selectedFarmId) qs.set('farmId', String(selectedFarmId));
      const res = await authFetch(`/api/analytics/production?${qs.toString()}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [periodDays, selectedFarmId, session.activeCompany?.id]);

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/production', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        speciesId,
        metricType,
        quantity: Number(quantity),
        unit,
        mortalityCount: Number(mortalityCount || 0),
      }),
    });
    if (res.ok) {
      setShowModal(false);
      void load();
    }
  };

  const speciesMap = new Map(session.species.map((s) => [s.id, s.name]));

  if (loading || !data) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  const k = data.kpis;
  const chartData = data.records.slice(-21).map((r) => ({
    date: r.recordedDate,
    metric: r.metricType,
    qty: r.quantity,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Production &amp; Biological KPI Analytics</h2>
          <p className="text-xs text-slate-500">
            FCR, Average Daily Gain (ADG), Mortality Rate &amp; Laying Production Rate computed from stored records
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { label: '7D', val: 7 },
              { label: '30D', val: 30 },
              { label: '90D', val: 90 },
              { label: '1Y', val: 365 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => setPeriodDays(p.val)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  periodDays === p.val ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {session.permissions.livestock?.canCreate && (
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Production</span>
            </button>
          )}
        </div>
      </div>

      {/* Formula-Verified KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Feed Conversion Ratio (FCR)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">{k.fcr}</div>
          <div className="mt-1 text-xs text-slate-500">Feed {formatNumber(k.totalFeedKg)} kg / Gain {formatNumber(k.totalWeightGainKg)} kg</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Average Daily Gain (ADG)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">{k.avgAdgKg} kg/day</div>
          <div className="mt-1 text-xs text-slate-500">Computed from individual weight histories</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Batch Mortality Rate</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">{k.mortalityRatePct}%</div>
          <div className="mt-1 text-xs text-slate-500">Deaths / Initial Population × 100</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Layer Hen-Day Production Rate</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">{k.layerProductionRatePct}%</div>
          <div className="mt-1 text-xs text-slate-500">
            {formatNumber(k.totalEggs)} eggs · {formatNumber(k.totalMilkLiters)} L milk
          </div>
        </div>
      </div>

      {/* Production Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">Production Volume Across Period ({periodDays} days)</h3>
          <span className="font-mono text-xs text-slate-500">Feed Cost: {formatCurrency(k.totalFeedCost, currency)}</span>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip />
              <Bar dataKey="qty" name="Output Quantity" fill="#14532D" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium">Species</th>
                <th className="py-2.5 px-4 font-medium">Metric</th>
                <th className="py-2.5 px-4 font-medium text-right">Quantity</th>
                <th className="py-2.5 px-4 font-medium">Grade</th>
                <th className="py-2.5 px-4 font-medium text-right">Mortality</th>
                <th className="py-2.5 px-4 font-medium">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.records.slice().reverse().slice(0, 20).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.recordedDate}</td>
                  <td className="py-2.5 px-4 text-xs font-medium text-slate-900">{speciesMap.get(r.speciesId) || '-'}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{r.metricType}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatNumber(r.quantity)} {r.unit}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.qualityGrade}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-red-700">{r.mortalityCount}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.recordedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleLog} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Record Production Output</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={speciesId} onChange={(e) => setSpeciesId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.species.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={metricType} onChange={(e) => setMetricType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Milk">Milk</option>
                  <option value="Eggs">Eggs</option>
                  <option value="Weight Gain">Weight Gain</option>
                  <option value="Meat Harvest">Meat Harvest</option>
                  <option value="Aquaculture Harvest">Aquaculture Harvest</option>
                </select>
                <input required value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit (Liters, Eggs, kg)" className="rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input required type="number" step="0.1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Quantity" className="rounded-lg border border-slate-200 px-3 py-2" />
                <input type="number" min="0" value={mortalityCount} onChange={(e) => setMortalityCount(e.target.value)} placeholder="Mortality Count" className="rounded-lg border border-slate-200 px-3 py-2" />
              </div>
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
