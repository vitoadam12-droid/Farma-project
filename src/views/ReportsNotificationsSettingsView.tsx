import React, { useEffect, useState } from 'react';
import { Bell, Check, Download, FileSpreadsheet, Printer, Shield, Plus, BookOpen } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { exportRowsToCsv, exportRowsToExcel } from '../lib/format';
import { ROLE_LABELS, type UserRole } from '../lib/rbac';
import type { SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

export const ReportsView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [reportType, setReportType] = useState('production');
  const [farmId, setFarmId] = useState('');
  const [speciesId, setSpeciesId] = useState('');
  const [startDate, setStartDate] = useState('2026-12-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [report, setReport] = useState<{
    title: string;
    containsSimulatedData: boolean;
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ reportType, startDate, endDate });
      if (farmId) qs.set('farmId', farmId);
      if (speciesId) qs.set('speciesId', speciesId);
      const res = await authFetch(`/api/reports?${qs.toString()}`);
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || 'Failed to generate report');
        setReport(null);
        return;
      }
      setReport(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, [reportType, farmId, speciesId, startDate, endDate, session.activeCompany?.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Reporting &amp; Documentation Center</h2>
          <p className="text-xs text-slate-500">Generated directly from live PostgreSQL records with CSV, Excel &amp; PDF export</p>
        </div>
        {report && report.rows.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportRowsToCsv(`farma-${reportType}.csv`, report.rows)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => exportRowsToExcel(`farma-${reportType}.xls`, report.title, report.rows)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs no-print">
        <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
          <option value="production">Production &amp; Harvest</option>
          <option value="population">Animal Population</option>
          <option value="health">Health &amp; Veterinary</option>
          <option value="financial">Financial Performance</option>
          <option value="iot">IoT Environmental History</option>
        </select>
        <select value={farmId} onChange={(e) => setFarmId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
          <option value="">All Farm Locations</option>
          {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={speciesId} onChange={(e) => setSpeciesId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
          <option value="">All Species</option>
          {session.species.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2" />
        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2" />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">{error}</div>
      )}

      {report && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{report.title}</h3>
              <p className="text-xs text-slate-500">
                {session.activeCompany?.name} · {report.rows.length} rows
                {report.containsSimulatedData && ' · Includes SIMULATED IoT sensor records'}
              </p>
            </div>
            {report.containsSimulatedData && (
              <span className="text-xs font-semibold text-amber-800">Contains Simulated Telemetry</span>
            )}
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Compiling report...</div>
          ) : report.rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No records found for selected filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    {Object.keys(report.rows[0]).map((col) => (
                      <th key={col} className="py-2.5 px-4 font-medium whitespace-nowrap">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      {Object.values(row).map((val, cIdx) => (
                        <td key={cIdx} className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                          {String(val ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const NotificationsView: React.FC<{ session: SessionPayload; wsVersion: number }> = ({ session, wsVersion }) => {
  const [alerts, setAlerts] = useState<Array<{
    id: number;
    category: string;
    severity: string;
    title: string;
    message: string;
    status: string;
    dataSource: string;
    createdAt: string;
  }>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const res = await authFetch('/api/alerts');
      if (res.ok) {
        const json = await res.json();
        setAlerts(json.alerts || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id, wsVersion]);

  const resolve = async (id: number, status: string) => {
    const res = await authFetch(`/api/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    if (res.ok) void load();
  };

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Centralized Notification Center</h2>
        <p className="text-xs text-slate-500">Health, environmental, inventory, breeding &amp; task alerts by priority</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {alerts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No notifications recorded.</div>
        ) : (
          alerts.map((a) => (
            <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <Bell className="w-3.5 h-3.5 text-slate-400" />
                  <StatusLabel status={a.severity} />
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-700">{a.category}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900">{a.title}</div>
                <div className="text-xs text-slate-600">{a.message}</div>
              </div>
              <div className="flex items-center gap-2">
                <StatusLabel status={a.status} />
                {a.status === 'Active' && (
                  <button
                    type="button"
                    onClick={() => void resolve(a.id, 'Resolved')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Resolve</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const SettingsView: React.FC<{
  session: SessionPayload;
  onRefreshSession: () => void;
  rolePreview: UserRole | null;
  onRolePreviewChange: (r: UserRole | null) => void;
}> = ({ session, onRefreshSession, rolePreview, onRolePreviewChange }) => {
  const [tab, setTab] = useState<'company' | 'species' | 'rbac' | 'api' | 'audit'>('company');
  const [currency, setCurrency] = useState(session.activeCompany?.currency || 'IDR');
  const [timezone, setTimezone] = useState(session.activeCompany?.timezone || 'Asia/Jakarta');
  const [newCompName, setNewCompName] = useState('');
  const [newCompCode, setNewCompCode] = useState('');

  const [spName, setSpName] = useState('');
  const [spGroup, setSpGroup] = useState('Custom');
  const [spMode, setSpMode] = useState<'Individual' | 'Group'>('Individual');

  const [rbacData, setRbacData] = useState<{
    roles: UserRole[];
    modules: string[];
    permissions: Array<{ role: string; module: string; canView: boolean; canCreate: boolean; canEdit: boolean; canApprove: boolean }>;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; userEmail: string; action: string; entityType: string; createdAt: string }>>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (tab === 'rbac') {
      void authFetch('/api/settings/rbac').then(async (r) => {
        if (r.ok) setRbacData(await r.json());
      });
    } else if (tab === 'audit') {
      void authFetch('/api/audit-logs').then(async (r) => {
        if (r.ok) {
          const d = await r.json();
          setAuditLogs(d.logs || []);
        }
      });
    }
  }, [tab, session.activeCompany?.id]);

  const saveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch(`/api/companies/${session.activeCompany.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ currency, timezone }),
    });
    if (res.ok) {
      setSavedMsg('Company currency & timezone saved.');
      onRefreshSession();
    }
  };

  const createCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/companies', {
      method: 'POST',
      body: JSON.stringify({ name: newCompName, code: newCompCode, currency: 'IDR' }),
    });
    if (res.ok) {
      setNewCompName('');
      setNewCompCode('');
      setSavedMsg('New company tenant registered.');
      onRefreshSession();
    }
  };

  const createCustomSpecies = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/species', {
      method: 'POST',
      body: JSON.stringify({ name: spName, categoryGroup: spGroup, managementMode: spMode }),
    });
    if (res.ok) {
      setSpName('');
      setSavedMsg('Custom livestock category added.');
      onRefreshSession();
    }
  };

  const togglePerm = async (role: string, mod: string, field: 'canView' | 'canCreate' | 'canEdit' | 'canApprove', val: boolean) => {
    const existing = rbacData?.permissions.find((p) => p.role === role && p.module === mod) || {
      canView: false,
      canCreate: false,
      canEdit: false,
      canApprove: false,
    };
    const next = { ...existing, [field]: val };
    const res = await authFetch('/api/settings/rbac', {
      method: 'PUT',
      body: JSON.stringify({ role, module: mod, ...next }),
    });
    if (res.ok) {
      const refreshed = await authFetch('/api/settings/rbac');
      if (refreshed.ok) setRbacData(await refreshed.json());
      onRefreshSession();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Platform Settings, RBAC &amp; API Reference</h2>
          <p className="text-xs text-slate-500">Multi-tenant configuration, currency preferences, custom species, permissions &amp; Android REST docs</p>
        </div>
        {savedMsg && <span className="text-xs font-medium text-emerald-700">{savedMsg}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {[
          { id: 'company', label: 'Company & Currency' },
          { id: 'species', label: 'Livestock Modules' },
          { id: 'rbac', label: 'RBAC Matrix' },
          { id: 'api', label: 'Android & IoT API Docs' },
          { id: 'audit', label: 'Audit Trail' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={saveCompanySettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Active Company Localization</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="text-xs text-slate-500">Default Financial Currency</label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="IDR">Indonesian Rupiah (IDR)</option>
                  <option value="USD">US Dollar (USD)</option>
                  <option value="SGD">Singapore Dollar (SGD)</option>
                  <option value="EUR">Euro (EUR)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500">Timezone</label>
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                  <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                  <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
            </div>
            <button type="submit" className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer">
              Save Preferences
            </button>
          </form>

          <form onSubmit={createCompany} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Register New Enterprise Company</h3>
            <p className="text-xs text-slate-500">Create an isolated tenant with separate farms, livestock, and financial ledgers.</p>
            <div className="space-y-3 text-sm">
              <input required value={newCompName} onChange={(e) => setNewCompName(e.target.value)} placeholder="Company Legal Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={newCompCode} onChange={(e) => setNewCompCode(e.target.value)} placeholder="Short Code (e.g. JAYA-AGRO)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              <span>Create Company Tenant</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'species' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Configured Livestock Categories ({session.species.length})</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {session.species.map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-medium text-slate-900">{s.name}</span>
                    <span className="text-slate-500"> · {s.categoryGroup}</span>
                  </div>
                  <span className="font-mono text-slate-600">{s.managementMode}</span>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={createCustomSpecies} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-semibold text-slate-900">Add Configurable Livestock Category</h3>
            <div className="space-y-3 text-sm">
              <input required value={spName} onChange={(e) => setSpName(e.target.value)} placeholder="Category Name (e.g. Quail, Ostrich, Deer)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={spGroup} onChange={(e) => setSpGroup(e.target.value)} placeholder="Group (Avian, Ruminant, Custom)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <select value={spMode} onChange={(e) => setSpMode(e.target.value as 'Individual' | 'Group')} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="Individual">Individual Animal Tracking</option>
                <option value="Group">Group / Flock / Pond Batch Tracking</option>
              </select>
            </div>
            <button type="submit" className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer">
              Add Livestock Module
            </button>
          </form>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="space-y-4">
          {(session.user.role === 'SUPER_ADMIN' || session.user.role === 'COMPANY_OWNER') && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Shield className="w-4 h-4 text-emerald-700" />
                <span>Test Role Enforcement (Server-verified via X-Farma-Role-View):</span>
              </div>
              <select
                value={rolePreview || ''}
                onChange={(e) => onRolePreviewChange((e.target.value || null) as UserRole | null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5"
              >
                <option value="">My Actual Role ({ROLE_LABELS[session.user.role]})</option>
                {Object.entries(ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>Preview as {label}</option>
                ))}
              </select>
            </div>
          )}

          {rbacData && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Module</th>
                    {rbacData.roles.slice(0, 4).map((role) => (
                      <th key={role} className="py-2.5 px-3 font-medium">{ROLE_LABELS[role]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rbacData.modules.map((mod) => (
                    <tr key={mod}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 capitalize">{mod}</td>
                      {rbacData.roles.slice(0, 4).map((role) => {
                        const p = rbacData.permissions.find((x) => x.role === role && x.module === mod);
                        return (
                          <td key={role} className="py-2.5 px-3 space-x-2">
                            <label className="inline-flex items-center gap-1">
                              <input type="checkbox" checked={Boolean(p?.canView)} onChange={(e) => void togglePerm(role, mod, 'canView', e.target.checked)} />
                              <span>V</span>
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <input type="checkbox" checked={Boolean(p?.canCreate)} onChange={(e) => void togglePerm(role, mod, 'canCreate', e.target.checked)} />
                              <span>C</span>
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <input type="checkbox" checked={Boolean(p?.canApprove)} onChange={(e) => void togglePerm(role, mod, 'canApprove', e.target.checked)} />
                              <span>A</span>
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'api' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <BookOpen className="w-4 h-4 text-emerald-700" />
            <span>REST &amp; WebSocket API Endpoints for Native Android (Flutter / Kotlin) &amp; IoT Gateways</span>
          </div>
          <p className="text-slate-600">
            All mobile and web routes share the same PostgreSQL database and enforce Firebase ID Token Bearer authentication (`Authorization: Bearer &lt;idToken&gt;`).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono">
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-emerald-800">GET /api/session</div>
              <div className="text-slate-600 mt-1">Returns authenticated user, company scope, farms, species &amp; RBAC permissions.</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-emerald-800">GET /api/livestock/qr/:code</div>
              <div className="text-slate-600 mt-1">Instant QR/RFID animal or batch lookup with full medical &amp; transfer history.</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-emerald-800">POST /api/sync/offline</div>
              <div className="text-slate-600 mt-1">Idempotent batch sync for offline Android actions using `clientTxId` deduplication.</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-emerald-800">POST /api/iot/ingest</div>
              <div className="text-slate-600 mt-1">MQTT/HTTP bridge endpoint (`X-Device-Token`) tagging `hardware_mqtt_api` readings &amp; WS broadcast.</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
          {auditLogs.map((l) => (
            <div key={l.id} className="px-4 py-2.5 flex items-center justify-between">
              <div>
                <span className="font-mono font-semibold text-slate-900">{l.action}</span>
                <span className="text-slate-500"> · {l.entityType} · {l.userEmail}</span>
              </div>
              <span className="font-mono text-slate-500">{new Date(l.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
