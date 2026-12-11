import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Sprout } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export const LoginView: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in could not be completed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12 items-stretch">
      <div className="lg:col-span-5 flex flex-col justify-between p-8 lg:p-14 bg-white border-r border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#14532D] flex items-center justify-center text-white">
            <Sprout className="w-5 h-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">FARMA</span>
        </div>

        <div className="max-w-md py-12">
          <p className="text-xs font-medium text-emerald-800 tracking-wide">
            Enterprise Smart Livestock Operations
          </p>
          <h1 className="mt-3 text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
            Unified control across every barn, pond, herd, and flock.
          </h1>
          <p className="mt-4 text-sm text-slate-600 leading-relaxed">
            Monitor cattle, goats, sheep, poultry, ducks, swine, rabbits, horses, and aquaculture
            with PostgreSQL-backed records, real-time IoT telemetry, IDR financial reporting, and
            offline-capable mobile field operations.
          </p>

          {error && (
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="mt-8 w-full inline-flex items-center justify-center gap-3 rounded-lg bg-[#14532D] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <span>{loading ? 'Signing in...' : 'Sign in with Google Workspace'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Tenant-isolated access · Role-based permissions · Audited operations</span>
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center gap-2">
          <span>FARMA Enterprise Platform</span>
          <span aria-hidden="true">·</span>
          <span>PostgreSQL &amp; IoT Ready</span>
        </div>
      </div>

      <div className="hidden lg:block lg:col-span-7 relative bg-slate-900 overflow-hidden">
        <img
          src="/src/assets/images/farma_enterprise_campus_1797002294654.jpg"
          alt="FARMA modern multi-species livestock enterprise campus"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent flex flex-col justify-end p-12">
          <div className="max-w-xl text-white">
            <p className="text-xs font-medium text-emerald-300">
              Multi-Farm Command · Nusantara Agro Livestocks
            </p>
            <p className="mt-2 text-xl font-semibold leading-snug">
              Real-time livestock visibility from dairy parlors and closed poultry houses to coastal aquaculture ponds.
            </p>
            <div className="mt-6 grid grid-cols-3 gap-6 border-t border-white/20 pt-5 text-xs">
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums">12+</div>
                <div className="text-slate-300 mt-0.5">Species &amp; Custom Modules</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums">8 Roles</div>
                <div className="text-slate-300 mt-0.5">Backend RBAC Enforcement</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums">Offline</div>
                <div className="text-slate-300 mt-0.5">Idempotent Field Sync</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
