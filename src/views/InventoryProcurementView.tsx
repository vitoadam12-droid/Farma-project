import React, { useEffect, useState } from 'react';
import { Package, Plus, ArrowDownUp, ShoppingCart, CheckCircle2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCurrency, formatNumber } from '../lib/format';
import type { SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface InventoryItem {
  id: number;
  farmId: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minThreshold: number;
  unitCost: number;
  lotNumber: string;
  expirationDate: string | null;
}

interface StockMovement {
  id: number;
  inventoryItemId: number;
  movementType: string;
  quantity: number;
  referenceCode: string;
  notes: string;
  performedBy: string;
  movementDate: string;
}

const INVENTORY_CATEGORIES = [
  'Feed',
  'Medicine',
  'Vaccines',
  'Vitamins',
  'Equipment',
  'Cleaning supplies',
  'Farm tools',
  'Packaging materials',
];

export const InventoryView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [catFilter, setCatFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'item' | 'movement' | null>(null);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Medicine');
  const [unit, setUnit] = useState('unit');
  const [stock, setStock] = useState('20');
  const [minThreshold, setMinThreshold] = useState('10');
  const [unitCost, setUnitCost] = useState('50000');
  const [lotNumber, setLotNumber] = useState('');
  const [expirationDate, setExpirationDate] = useState('');

  const [mvItemId, setMvItemId] = useState<number>(0);
  const [mvType, setMvType] = useState('Stock In');
  const [mvQty, setMvQty] = useState('10');
  const [mvNotes, setMvNotes] = useState('');

  const currency = session.activeCompany?.currency || 'IDR';
  const canCreate = session.permissions.inventory?.canCreate;
  const canEdit = session.permissions.inventory?.canEdit;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/inventory');
      if (res.ok) {
        const json = await res.json();
        setItems(json.items || []);
        setMovements(json.movements || []);
        if (json.items?.length > 0 && !mvItemId) setMvItemId(json.items[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/inventory/items', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        sku,
        name,
        category,
        unit,
        currentStock: Number(stock),
        minThreshold: Number(minThreshold),
        unitCost: Number(unitCost),
        lotNumber,
        expirationDate: expirationDate || null,
      }),
    });
    if (res.ok) {
      setModal(null);
      setSku('');
      setName('');
      void load();
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/inventory/movements', {
      method: 'POST',
      body: JSON.stringify({
        inventoryItemId: mvItemId,
        movementType: mvType,
        quantity: Number(mvQty),
        notes: mvNotes,
      }),
    });
    if (res.ok) {
      setModal(null);
      setMvNotes('');
      void load();
    }
  };

  const filtered = catFilter ? items.filter((i) => i.category === catFilter) : items;
  const totalValuation = items.reduce((s, i) => s + i.currentStock * i.unitCost, 0);
  const itemMap = new Map(items.map((i) => [i.id, i.name]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Centralized Inventory</h2>
          <p className="text-xs text-slate-500">
            Total Inventory Valuation: <span className="font-mono font-semibold text-slate-900">{formatCurrency(totalValuation, currency)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700"
          >
            <option value="">All 8 Categories</option>
            {INVENTORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          {canEdit && (
            <button
              type="button"
              onClick={() => setModal('movement')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              <span>Stock Movement</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => setModal('item')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New SKU</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">SKU / Lot</th>
                <th className="py-2.5 px-4 font-medium">Item Name</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium text-right">Stock</th>
                <th className="py-2.5 px-4 font-medium text-right">Unit Cost</th>
                <th className="py-2.5 px-4 font-medium">Expiry</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                    <div>{item.sku}</div>
                    <div className="text-slate-400">{item.lotNumber || '-'}</div>
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{item.name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{item.category}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatNumber(item.currentStock)} {item.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                    {formatCurrency(item.unitCost, currency)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{item.expirationDate || '-'}</td>
                  <td className="py-2.5 px-4">
                    <StatusLabel status={item.currentStock <= item.minThreshold ? 'Warning: Low Stock' : 'Healthy'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Movement Trail */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3 inline-flex items-center gap-2">
          <Package className="w-4 h-4 text-emerald-700" />
          <span>Stock Movement Audit History</span>
        </h3>
        <div className="divide-y divide-slate-100 text-xs">
          {movements.slice(0, 10).map((m) => (
            <div key={m.id} className="py-2.5 flex items-center justify-between">
              <div>
                <span className="font-medium text-slate-900">{itemMap.get(m.inventoryItemId) || `Item #${m.inventoryItemId}`}</span>
                <span className="text-slate-500"> · {m.movementType} · {m.notes || m.referenceCode}</span>
              </div>
              <div className="font-mono text-slate-700">
                {m.movementType === 'Stock Out' ? '-' : '+'}{m.quantity} · {m.movementDate}
              </div>
            </div>
          ))}
        </div>
      </div>

      {modal === 'item' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAddItem} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Register Inventory Item</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="col-span-2 rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU (INV-MED-020)" className="rounded-lg border border-slate-200 px-3 py-2" />
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                {INVENTORY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Item Name" className="col-span-2 rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit (kg, vial, liter)" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input required type="number" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Initial Stock" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input required type="number" value={minThreshold} onChange={(e) => setMinThreshold(e.target.value)} placeholder="Min Threshold" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input required type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="Unit Cost" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} placeholder="Lot / Batch #" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input type="date" value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save SKU</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'movement' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAddMovement} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Record Stock In / Out / Adjustment</h3>
            <div className="space-y-3 text-sm">
              <select value={mvItemId} onChange={(e) => setMvItemId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {items.map((i) => <option key={i.id} value={i.id}>{i.sku} · {i.name} ({i.currentStock} {i.unit})</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={mvType} onChange={(e) => setMvType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Stock In">Stock In</option>
                  <option value="Stock Out">Stock Out</option>
                  <option value="Adjustment">Adjustment</option>
                </select>
                <input required type="number" step="0.1" min="0.1" value={mvQty} onChange={(e) => setMvQty(e.target.value)} placeholder="Quantity" className="rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <input value={mvNotes} onChange={(e) => setMvNotes(e.target.value)} placeholder="Reason / Reference" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Apply Movement</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface Supplier {
  id: number;
  name: string;
  category: string;
  contactPerson: string;
  phone: string;
  email: string;
}

interface PurchaseOrder {
  id: number;
  farmId: number;
  supplierId: number;
  poNumber: string;
  category: string;
  items: Array<{ inventoryItemId?: number; itemName: string; qty: number; unit: string; unitCost: number }>;
  totalAmount: number;
  status: string;
  expectedDate: string;
  receivedDate: string | null;
}

export const ProcurementView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invItems, setInvItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'po' | 'supplier' | null>(null);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [supplierId, setSupplierId] = useState<number>(0);
  const [selectedInvId, setSelectedInvId] = useState<number>(0);
  const [poQty, setPoQty] = useState('25');

  const [supName, setSupName] = useState('');
  const [supCat, setSupCat] = useState('Feed & Nutrition');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');

  const currency = session.activeCompany?.currency || 'IDR';
  const canCreate = session.permissions.procurement?.canCreate;
  const canApprove = session.permissions.procurement?.canApprove;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/procurement');
      if (res.ok) {
        const json = await res.json();
        setOrders(json.orders || []);
        setSuppliers(json.suppliers || []);
        setInvItems(json.inventoryItems || []);
        if (json.suppliers?.length > 0 && !supplierId) setSupplierId(json.suppliers[0].id);
        if (json.inventoryItems?.length > 0 && !selectedInvId) setSelectedInvId(json.inventoryItems[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = invItems.find((i) => i.id === selectedInvId);
    if (!inv) return;
    const res = await authFetch('/api/procurement/orders', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        supplierId,
        category: inv.category,
        items: [{ inventoryItemId: inv.id, itemName: inv.name, qty: Number(poQty), unit: inv.unit, unitCost: inv.unitCost }],
      }),
    });
    if (res.ok) {
      setModal(null);
      void load();
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/procurement/suppliers', {
      method: 'POST',
      body: JSON.stringify({ name: supName, category: supCat, contactPerson: supContact, phone: supPhone }),
    });
    if (res.ok) {
      setModal(null);
      setSupName('');
      void load();
    }
  };

  const handleReceive = async (poId: number) => {
    const res = await authFetch(`/api/procurement/orders/${poId}/receive`, { method: 'POST' });
    if (res.ok) void load();
  };

  const supMap = new Map(suppliers.map((s) => [s.id, s]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Procurement &amp; Suppliers</h2>
          <p className="text-xs text-slate-500">Purchase orders, goods receiving into inventory, and automatic finance posting</p>
        </div>
        {canCreate && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setModal('supplier')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Supplier</span>
            </button>
            <button
              type="button"
              onClick={() => setModal('po')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Create Purchase Order</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">PO Number</th>
                <th className="py-2.5 px-4 font-medium">Supplier</th>
                <th className="py-2.5 px-4 font-medium">Items</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Amount</th>
                <th className="py-2.5 px-4 font-medium">Expected / Received</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">{po.poNumber}</td>
                  <td className="py-3 px-4 text-xs text-slate-700">{supMap.get(po.supplierId)?.name || '-'}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {po.items.map((it, idx) => (
                      <div key={idx}>{it.itemName} × {it.qty} {it.unit}</div>
                    ))}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(po.totalAmount, currency)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">
                    {po.receivedDate ? `Rec'd ${po.receivedDate}` : `ETA ${po.expectedDate}`}
                  </td>
                  <td className="py-3 px-4"><StatusLabel status={po.status} /></td>
                  <td className="py-3 px-4 text-right">
                    {canApprove && po.status !== 'Received' && (
                      <button
                        type="button"
                        onClick={() => void handleReceive(po.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Receive Goods</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suppliers Directory */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Approved Suppliers</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {suppliers.map((s) => (
            <div key={s.id} className="border border-slate-200 rounded-lg p-3.5 text-xs">
              <div className="font-semibold text-slate-900">{s.name}</div>
              <div className="text-slate-500 mt-0.5">{s.category} · {s.contactPerson}</div>
              <div className="font-mono text-slate-600 mt-1">{s.phone} · {s.email}</div>
            </div>
          ))}
        </div>
      </div>

      {modal === 'po' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreatePo} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Create Purchase Order</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={supplierId} onChange={(e) => setSupplierId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={selectedInvId} onChange={(e) => setSelectedInvId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {invItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({formatCurrency(i.unitCost, currency)}/{i.unit})</option>)}
              </select>
              <input required type="number" min="1" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="Order Quantity" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Issue PO</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'supplier' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSupplier} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Register Supplier</h3>
            <div className="space-y-3 text-sm">
              <input required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Company Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={supCat} onChange={(e) => setSupCat(e.target.value)} placeholder="Category" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder="Contact Person" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="Phone" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Supplier</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
