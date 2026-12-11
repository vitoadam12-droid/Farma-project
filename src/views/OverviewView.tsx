import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, AlertTriangle, Radio, Thermometer } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCurrency, formatNumber } from '../lib/format';
import type { ModuleKey } from '../lib/rbac';
import type { SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface OverviewResponse {
  kpis: {
    totalLivestock: number;
    healthyCount: number;
    treatmentCount: number;
    milkToday: number;
    eggsToday: number;
    totalFeedKg: number;
    activeAlertsCount: number;
    totalRevenue: number;
    totalExpenses: number;
    netProfit: number;
    farmsCount: number;
  };
  productionTrend: Array<{ date: string; milkLiters: number; eggsCount: number; weightGainKg: number }>;
  populationBySpecies: Array<{ species: string; count: number; mode: string }>;
  healthDistribution: Array<{ status: string; count: number }>;
  farmComparison: Array<{ farmId: number; farmName: string; code: string; population: number; revenue: number; expenses: number }>;
  activeAlerts: Array<{ id: number; title: string; message: string; severity: string; category: string; dataSource: string; createdAt: string }>;
  environmentalWidgets: Array<{
    device: { id: number; name: string; deviceCode: string; status: string; dataSource: string };
    reading: { temperatureC: number | null; humidityPct: number | null; ammoniaPpm: number | null; waterDoMgL: number | null; waterPh: number | null; dataSource: string } | null;
  }>;
  recentActivities: Array<{ id: number; action: string; entityType: string; userEmail: string; createdAt: string }>;
}

interface OverviewViewProps {
  session: SessionPayload;
  selectedFarmId: number | null;
  onNavigate: (mod: ModuleKey) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({ session, selectedFarmId, onNavigate }) => {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currency = session.activeCompany?.currency || 'IDR';
  const canViewFinance = session.permissions.finance?.canView;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const qs = selectedFarmId ? `?farmId=${selectedFarmId}` : '';
        const res = await authFetch(`/api/overview${qs}`);
        if (!res.ok) throw new Error('Unable to load overview metrics');
        const json = (await res.json()) as OverviewResponse;
        if (active) setData(json);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to fetch overview');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [session.activeCompany?.id, selectedFarmId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || 'No overview data available.'}
      </div>
    );
  }

  const k = data.kpis;
  const healthyPct = k.totalLivestock > 0 ? ((k.healthyCount / k.totalLivestock) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      {/* 8 Enterprise KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Livestock</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(k.totalLivestock)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {k.farmsCount} active farm locations
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Healthy Population</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatNumber(k.healthyCount)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {healthyPct}% herd &amp; flock wellness
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Under Treatment / Obs</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {formatNumber(k.treatmentCount)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('health')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            <span>Open Health Records</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Current Daily Production</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(k.milkToday)} L · {formatNumber(k.eggsToday)} Eggs
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Latest recorded dairy &amp; layer output</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Feed Inventory</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(k.totalFeedKg)} kg
          </div>
          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            <span>Manage Feed Stock</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Alerts</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-700">
            {formatNumber(k.activeAlertsCount)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            <span>Review Alert Center</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Revenue</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-800 truncate">
            {canViewFinance ? formatCurrency(k.totalRevenue, currency) : 'Restricted'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {canViewFinance ? 'Milk, egg & harvest sales' : 'Finance role required'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Operational Expenses</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 truncate">
            {canViewFinance ? formatCurrency(k.totalExpenses, currency) : 'Restricted'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {canViewFinance ? `Net ${formatCurrency(k.netProfit, currency)}` : 'Finance role required'}
          </div>
        </div>
      </div>

      {/* Primary Operational Sector Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('livestock')}
          className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-emerald-700 transition-colors cursor-pointer"
        >
          <div className="h-36 bg-slate-100 overflow-hidden">
            <img
              src="/src/assets/images/farma_dairy_cattle_1797002295843.jpg"
              alt="Dairy cattle and ruminant operations"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-4">
            <div className="text-sm font-semibold text-slate-900">Dairy, Beef &amp; Small Ruminants</div>
            <div className="mt-1 text-xs text-slate-500">Individual QR/RFID · Lactation · Breeding · ADG</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('livestock')}
          className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-emerald-700 transition-colors cursor-pointer"
        >
          <div className="h-36 bg-slate-100 overflow-hidden">
            <img
              src="/src/assets/images/farma_poultry_house_1797002294106.jpg"
              alt="Closed house poultry and swine sector"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-4">
            <div className="text-sm font-semibold text-slate-900">Poultry, Duck &amp; Swine Batches</div>
            <div className="mt-1 text-xs text-slate-500">Flock FCR · Egg Grades · Mortality · Farrowing</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('monitoring')}
          className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-emerald-700 transition-colors cursor-pointer"
        >
          <div className="h-36 bg-slate-100 overflow-hidden">
            <img
              src="/src/assets/images/farma_aquaculture_ponds_1797002293648.jpg"
              alt="Aquaculture shrimp and fish ponds"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-4">
            <div className="text-sm font-semibold text-slate-900">Coastal Aquaculture &amp; IoT</div>
            <div className="mt-1 text-xs text-slate-500">Stocking Density · Dissolved Oxygen · pH Telemetry</div>
          </div>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Production Output Trend</h2>
              <p className="text-xs text-slate-500">Daily milk yield (L) and commercial egg count</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              View Full Analytics
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.productionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Area yAxisId="left" type="monotone" dataKey="milkLiters" name="Milk (L)" stroke="#14532D" fill="#DCFCE7" strokeWidth={2} />
                <Area yAxisId="right" type="monotone" dataKey="eggsCount" name="Eggs" stroke="#D97706" fill="#FEF3C7" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Livestock Population by Species</h2>
            <p className="text-xs text-slate-500">Active headcount across individual &amp; batch records</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.populationBySpecies} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="species" width={120} tick={{ fontSize: 11, fill: '#0F172A' }} />
                <Tooltip />
                <Bar dataKey="count" name="Population" fill="#16A34A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Operational Grids: Barn Monitoring Widgets + Farm Comparison + Alerts & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Environmental Monitoring</h2>
              <p className="text-xs text-slate-500">Latest readings tagged by telemetry source</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              Open Barn Monitor
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.environmentalWidgets.map(({ device, reading }) => (
              <div key={device.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{device.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {device.deviceCode} · Source:{' '}
                    <span className="font-medium text-slate-700">
                      {reading?.dataSource === 'hardware_mqtt_api' ? 'Hardware API' : 'IoT Simulator'}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-xs">
                  {reading ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900 inline-flex items-center gap-1">
                        <Thermometer className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{reading.temperatureC ?? '-'}°C</span>
                      </div>
                      <div className="text-slate-500">
                        {reading.waterDoMgL !== null
                          ? `DO ${reading.waterDoMgL} mg/L · pH ${reading.waterPh ?? '-'}`
                          : `RH ${reading.humidityPct ?? '-'}% · NH3 ${reading.ammoniaPpm ?? '-'} ppm`}
                      </div>
                    </div>
                  ) : (
                    <span className="text-slate-400">No readings</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Critical &amp; Active Alerts</h2>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          {data.activeAlerts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">All farms operating within configured thresholds.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.activeAlerts.slice(0, 4).map((a) => (
                <div key={a.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <StatusLabel status={a.severity} />
                    <span className="text-xs text-slate-400">{a.category}</span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{a.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500 line-clamp-2">{a.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Health &amp; Audit</h2>
            <Radio className="w-4 h-4 text-slate-400" />
          </div>
          <div className="space-y-2 pb-4 border-b border-slate-100">
            {data.healthDistribution.map((h) => (
              <div key={h.status} className="flex items-center justify-between text-xs">
                <StatusLabel status={h.status} />
                <span className="font-mono tabular-nums font-semibold text-slate-800">{formatNumber(h.count)}</span>
              </div>
            ))}
          </div>
          <div className="pt-3 space-y-2">
            <div className="text-xs font-medium text-slate-500">Recent Audit Events</div>
            {data.recentActivities.slice(0, 4).map((act) => (
              <div key={act.id} className="text-xs text-slate-600 truncate">
                <span className="font-medium text-slate-800">{act.action}</span> · {act.entityType}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Farm Performance Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Farm Location Comparison</h2>
            <p className="text-xs text-slate-500">Population distribution and financial performance by location</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('farms')}
            className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            Manage Locations
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-5 font-medium">Code</th>
                <th className="py-2.5 px-5 font-medium">Farm Name</th>
                <th className="py-2.5 px-5 font-medium text-right">Active Population</th>
                <th className="py-2.5 px-5 font-medium text-right">Revenue</th>
                <th className="py-2.5 px-5 font-medium text-right">Expenses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.farmComparison.map((f) => (
                <tr key={f.farmId} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-5 font-mono text-xs text-slate-600">{f.code}</td>
                  <td className="py-2.5 px-5 font-medium text-slate-900">{f.farmName}</td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-800">
                    {formatNumber(f.population)}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-emerald-700">
                    {canViewFinance ? formatCurrency(f.revenue, currency) : 'Restricted'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-700">
                    {canViewFinance ? formatCurrency(f.expenses, currency) : 'Restricted'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
