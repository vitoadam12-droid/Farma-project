import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Lock, Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCurrency } from '../lib/format';
import type { SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface FinanceResponse {
  summary: { totalRevenue: number; totalExpense: number; netProfit: number };
  byCategory: Array<{ category: string; revenue: number; expense: number }>;
  transactions: Array<{
    id: number;
    farmId: number;
    txType: string;
    category: string;
    amount: number;
    currency: string;
    description: string;
    referenceCode: string;
    txDate: string;
  }>;
}

export const FinanceView: React.FC<{ session: SessionPayload; selectedFarmId: number | null }> = ({
  session,
  selectedFarmId,
}) => {
  const [data, setData] = useState<FinanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(selectedFarmId || session.farms[0]?.id || 1);
  const [txType, setTxType] = useState('Expense');
  const [category, setCategory] = useState('Feed');
  const [amount, setAmount] = useState('1500000');
  const [description, setDescription] = useState('');

  const currency = session.activeCompany?.currency || 'IDR';
  const canCreate = session.permissions.finance?.canCreate;

  const load = async () => {
    setLoading(true);
    setDenied(false);
    try {
      const qs = selectedFarmId ? `?farmId=${selectedFarmId}` : '';
      const res = await authFetch(`/api/finance${qs}`);
      if (res.status === 403) {
        setDenied(true);
        return;
      }
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [selectedFarmId, session.activeCompany?.id, session.effectiveRole]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/finance', {
      method: 'POST',
      body: JSON.stringify({ farmId, txType, category, amount: Number(amount), currency, description }),
    });
    if (res.ok) {
      setShowModal(false);
      setDescription('');
      void load();
    }
  };

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  if (denied) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">Financial Access Restricted</h3>
        <p className="mt-1 text-xs text-slate-500">
          Your active RBAC role ({session.effectiveRole}) does not have backend permission to view financial statements.
        </p>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Financial Management &amp; Profit / Loss ({currency})</h2>
          <p className="text-xs text-slate-500">
            Authorized financial ledger · Revenue, operational expenses, cost analysis &amp; cash flow
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Transaction</span>
          </button>
        )}
      </div>

      {/* Income Statement Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Revenue</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatCurrency(data.summary.totalRevenue, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Operating Expenses</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(data.summary.totalExpense, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Net Operating Profit (P&amp;L)</div>
          <div className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${data.summary.netProfit >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
            {formatCurrency(data.summary.netProfit, currency)}
          </div>
        </div>
      </div>

      {/* Category Breakdown Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">Revenue vs. Expense Breakdown by Category</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.byCategory}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
              <Bar dataKey="revenue" name="Revenue" fill="#16A34A" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" name="Expense" fill="#0F172A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium">Type</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium">Description</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount ({currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.transactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{t.txDate}</td>
                  <td className="py-2.5 px-4">
                    <StatusLabel status={t.txType === 'Revenue' ? 'Healthy' : 'Moderate'} />
                    <span className="ml-1 text-xs text-slate-700">{t.txType}</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium text-slate-800">{t.category}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{t.description}</td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${t.txType === 'Revenue' ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {t.txType === 'Revenue' ? '+' : '-'}{formatCurrency(t.amount, t.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Record Financial Transaction ({currency})</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={txType} onChange={(e) => setTxType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Revenue">Revenue</option>
                  <option value="Expense">Expense</option>
                </select>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Livestock Sales">Livestock Sales</option>
                  <option value="Milk & Dairy Sales">Milk &amp; Dairy Sales</option>
                  <option value="Egg Sales">Egg Sales</option>
                  <option value="Feed">Feed Expense</option>
                  <option value="Medication">Medication Expense</option>
                  <option value="Labor">Labor Expense</option>
                  <option value="Equipment">Equipment Purchase</option>
                  <option value="Maintenance & Energy">Maintenance</option>
                </select>
              </div>
              <input required type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono" />
              <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Transaction description" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Post Entry</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
