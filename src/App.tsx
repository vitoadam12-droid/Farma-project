import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CheckSquare,
  Cpu,
  DollarSign,
  FileText,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PawPrint,
  Settings,
  ShoppingCart,
  Smartphone,
  Stethoscope,
  Thermometer,
  Users,
  Wheat,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, setApiContextHeaders } from './lib/firebase';
import { ROLE_LABELS, type ModuleKey, type UserRole } from './lib/rbac';
import type { SessionPayload } from './types/farma';
import { LoginView } from './components/LoginView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OverviewView } from './views/OverviewView';
import { FarmLocationsView } from './views/FarmLocationsView';
import { LivestockView } from './views/LivestockView';
import { HealthView } from './views/HealthView';
import { BreedingView, FeedView } from './views/FeedBreedingView';
import { MonitoringIotView } from './views/MonitoringIotView';
import { AnalyticsView } from './views/AnalyticsView';
import { InventoryView, ProcurementView } from './views/InventoryProcurementView';
import { FinanceView } from './views/FinanceView';
import { EmployeesView, TasksView } from './views/WorkforceView';
import { NotificationsView, ReportsView, SettingsView } from './views/ReportsNotificationsSettingsView';
import { FieldModeView } from './views/FieldModeView';

const SIDEBAR_ITEMS: Array<{ id: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'farms', label: 'Farm Locations', icon: Building2 },
  { id: 'livestock', label: 'Livestock', icon: PawPrint },
  { id: 'health', label: 'Health & Veterinary', icon: Stethoscope },
  { id: 'feed', label: 'Feed Management', icon: Wheat },
  { id: 'monitoring', label: 'Barn Monitoring', icon: Thermometer },
  { id: 'breeding', label: 'Breeding & Reproduction', icon: HeartHandshake },
  { id: 'analytics', label: 'Production Analytics', icon: BarChart3 },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'procurement', label: 'Procurement', icon: ShoppingCart },
  { id: 'finance', label: 'Finance', icon: DollarSign },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'iot', label: 'IoT Devices', icon: Cpu },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [session, setSession] = useState<SessionPayload | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(null);
  const [rolePreview, setRolePreview] = useState<UserRole | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleKey>('overview');
  const [fieldMode, setFieldMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsVersion, setWsVersion] = useState(0);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setSession(null);
      }
    });
  }, []);

  const fetchSession = async () => {
    setSessionError(null);
    setApiContextHeaders(selectedCompanyId, rolePreview);
    try {
      const res = await authFetch('/api/session');
      if (!res.ok) throw new Error('Unable to establish FARMA workspace session');
      const data = (await res.json()) as SessionPayload;
      setSession(data);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Session error');
    }
  };

  useEffect(() => {
    if (fbUser) {
      void fetchSession();
    }
  }, [fbUser, selectedCompanyId, rolePreview]);

  // Live WebSocket telemetry & alerts stream
  useEffect(() => {
    if (!session?.activeCompany?.id) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?companyId=${session.activeCompany.id}`);
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = () => setWsVersion((v) => v + 1);
    return () => {
      ws.close();
    };
  }, [session?.activeCompany?.id]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Initializing FARMA workspace...
      </div>
    );
  }

  if (!fbUser) {
    return <LoginView />;
  }

  if (sessionError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Workspace Initialization Error</h2>
          <p className="text-xs text-red-700">{sessionError}</p>
          <button
            type="button"
            onClick={() => void fetchSession()}
            className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Loading enterprise farms and livestock data...
      </div>
    );
  }

  if (fieldMode) {
    return <FieldModeView session={session} onExitFieldMode={() => setFieldMode(false)} />;
  }

  const visibleSidebar = SIDEBAR_ITEMS.filter((item) => session.permissions[item.id]?.canView !== false);
  const currentItem = SIDEBAR_ITEMS.find((i) => i.id === activeModule) || SIDEBAR_ITEMS[0];

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewView session={session} selectedFarmId={selectedFarmId} onNavigate={setActiveModule} />;
      case 'farms':
        return <FarmLocationsView session={session} onRefreshSession={fetchSession} />;
      case 'livestock':
        return <LivestockView session={session} selectedFarmId={selectedFarmId} />;
      case 'health':
        return <HealthView session={session} selectedFarmId={selectedFarmId} />;
      case 'feed':
        return <FeedView session={session} />;
      case 'monitoring':
        return <MonitoringIotView session={session} mode="monitoring" wsVersion={wsVersion} />;
      case 'breeding':
        return <BreedingView session={session} />;
      case 'analytics':
        return <AnalyticsView session={session} selectedFarmId={selectedFarmId} />;
      case 'inventory':
        return <InventoryView session={session} />;
      case 'procurement':
        return <ProcurementView session={session} />;
      case 'finance':
        return <FinanceView session={session} selectedFarmId={selectedFarmId} />;
      case 'employees':
        return <EmployeesView session={session} />;
      case 'tasks':
        return <TasksView session={session} />;
      case 'iot':
        return <MonitoringIotView session={session} mode="iot" wsVersion={wsVersion} />;
      case 'reports':
        return <ReportsView session={session} />;
      case 'notifications':
        return <NotificationsView session={session} wsVersion={wsVersion} />;
      case 'settings':
        return (
          <SettingsView
            session={session}
            onRefreshSession={fetchSession}
            rolePreview={rolePreview}
            onRolePreviewChange={setRolePreview}
          />
        );
      default:
        return <OverviewView session={session} selectedFarmId={selectedFarmId} onNavigate={setActiveModule} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#14532D] flex items-center justify-center text-white font-bold text-sm">
              F
            </div>
            <span className="font-bold text-base tracking-tight text-slate-900">FARMA</span>
          </div>
          {session.activeCompany?.isDemo && (
            <span className="text-[11px] font-mono font-medium text-amber-700">DEMO</span>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {visibleSidebar.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#14532D] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2 py-1.5 text-xs">
            <div className="font-semibold text-slate-900 truncate">{session.user.displayName}</div>
            <div className="text-slate-500 truncate">{ROLE_LABELS[session.effectiveRole]}</div>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-base text-[#14532D]">FARMA</span>
              <button type="button" onClick={() => setMobileNavOpen(false)} className="p-2 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleSidebar.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      activeModule === item.id ? 'bg-[#14532D] text-white' : 'text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-900 truncate">{session.activeCompany?.name}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-emerald-800 whitespace-nowrap">{currentItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {session.companies.length > 1 && (
              <select
                value={session.activeCompany?.id}
                onChange={(e) => {
                  setSelectedCompanyId(Number(e.target.value));
                  setSelectedFarmId(null);
                }}
                aria-label="Select Company"
                className="hidden sm:block text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
              >
                {session.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.isDemo ? '(Demo)' : ''}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedFarmId || ''}
              onChange={(e) => setSelectedFarmId(e.target.value ? Number(e.target.value) : null)}
              aria-label="Filter Farm Location"
              className="hidden md:block text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700 max-w-[180px]"
            >
              <option value="">All Farms</option>
              {session.farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            <span
              className="hidden xl:inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap"
              title="Real-time WebSocket stream"
            >
              <Activity className={`w-3.5 h-3.5 ${wsConnected ? 'text-emerald-700' : 'text-slate-400'}`} />
              <span>{wsConnected ? 'Live' : 'Connecting'}</span>
            </span>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setFieldMode(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Field Mode</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {renderModule()}
        </main>
      </div>
    </div>
  );
}
