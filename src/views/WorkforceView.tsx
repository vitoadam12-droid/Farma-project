import React, { useEffect, useState } from 'react';
import { CheckSquare, Plus, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { FarmLocation, SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface Employee {
  id: number;
  farmId: number;
  fullName: string;
  roleTitle: string;
  rbacRole: string;
  phone: string;
  shift: string;
  attendanceToday: string;
  performanceScore: number;
}

interface FarmTask {
  id: number;
  farmId: number;
  locationId: number | null;
  assignedToEmployeeId: number | null;
  title: string;
  category: string;
  priority: string;
  status: string;
  dueDate: string;
  approvedBy: string | null;
  notes: string;
}

export const EmployeesView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [rbacRole, setRbacRole] = useState('FARM_WORKER');
  const [phone, setPhone] = useState('');
  const [shift, setShift] = useState('Morning (06:00-14:00)');

  const canCreate = session.permissions.employees?.canCreate;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/workforce');
      if (res.ok) {
        const json = await res.json();
        setEmployees(json.employees || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/workforce/employees', {
      method: 'POST',
      body: JSON.stringify({ farmId, fullName, roleTitle, rbacRole, phone, shift }),
    });
    if (res.ok) {
      setShowModal(false);
      setFullName('');
      setRoleTitle('');
      void load();
    }
  };

  const farmMap = new Map(session.farms.map((f) => [f.id, f.name]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Workforce &amp; Shift Roster</h2>
          <p className="text-xs text-slate-500">Employee profiles, farm assignments, attendance &amp; role scopes</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Employee</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Employee</th>
                <th className="py-2.5 px-4 font-medium">Role &amp; RBAC</th>
                <th className="py-2.5 px-4 font-medium">Assigned Farm</th>
                <th className="py-2.5 px-4 font-medium">Shift</th>
                <th className="py-2.5 px-4 font-medium">Attendance</th>
                <th className="py-2.5 px-4 font-medium text-right">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      {emp.fullName}
                    </div>
                    <div className="text-xs font-mono text-slate-500">{emp.phone}</div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-medium text-slate-800">{emp.roleTitle}</div>
                    <div className="text-slate-500 font-mono">{emp.rbacRole}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{farmMap.get(emp.farmId) || '-'}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{emp.shift}</td>
                  <td className="py-3 px-4"><StatusLabel status={emp.attendanceToday} /></td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {emp.performanceScore}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAdd} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Add Farm Employee</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Job Title (e.g. Barn Technician)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <select value={rbacRole} onChange={(e) => setRbacRole(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="FARM_WORKER">Farm Worker</option>
                <option value="SUPERVISOR">Supervisor</option>
                <option value="VETERINARIAN">Veterinarian</option>
                <option value="FARM_MANAGER">Farm Manager</option>
                <option value="INVENTORY_STAFF">Inventory Staff</option>
                <option value="FINANCE_STAFF">Finance Staff</option>
              </select>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+62...)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input value={shift} onChange={(e) => setShift(e.target.value)} placeholder="Shift Schedule" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Employee</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const TasksView: React.FC<{ session: SessionPayload }> = ({ session }) => {
  const [tasks, setTasks] = useState<FarmTask[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [locations, setLocations] = useState<FarmLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [locationId, setLocationId] = useState<string>('');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Feeding');
  const [priority, setPriority] = useState('High');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));

  const canCreate = session.permissions.tasks?.canCreate;
  const canEdit = session.permissions.tasks?.canEdit;
  const canApprove = session.permissions.tasks?.canApprove;

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/workforce');
      if (res.ok) {
        const json = await res.json();
        setTasks(json.tasks || []);
        setEmployees(json.employees || []);
        setLocations(json.locations || []);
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
    const res = await authFetch('/api/workforce/tasks', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        locationId: locationId ? Number(locationId) : null,
        assignedToEmployeeId: assignedTo ? Number(assignedTo) : null,
        title,
        category,
        priority,
        dueDate,
      }),
    });
    if (res.ok) {
      setShowModal(false);
      setTitle('');
      void load();
    }
  };

  const updateTaskStatus = async (id: number, status: string) => {
    const res = await authFetch(`/api/workforce/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) void load();
  };

  const empMap = new Map(employees.map((e) => [e.id, e.fullName]));
  const locMap = new Map(locations.map((l) => [l.id, l.name]));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Daily Tasks &amp; Supervisor Approvals</h2>
          <p className="text-xs text-slate-500">Feeding, barn cleaning, water checks, inspections &amp; mobile field verification</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Assign Task</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {tasks.map((t) => (
          <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/50">
            <div>
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="font-medium text-sm text-slate-900">{t.title}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {t.category} · {locMap.get(t.locationId || 0) || 'Farm-wide'} · Assignee:{' '}
                {empMap.get(t.assignedToEmployeeId || 0) || 'Unassigned'} · Due {t.dueDate}
              </div>
              {t.notes && <div className="mt-1 text-xs text-slate-600">{t.notes}</div>}
            </div>
            <div className="flex items-center gap-3">
              <StatusLabel status={t.priority} />
              <StatusLabel status={t.status} />
              {canEdit && (t.status === 'Pending' || t.status === 'In Progress') && (
                <button
                  type="button"
                  onClick={() => void updateTaskStatus(t.id, 'Awaiting Approval')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Submit Complete
                </button>
              )}
              {canApprove && t.status === 'Awaiting Approval' && (
                <button
                  type="button"
                  onClick={() => void updateTaskStatus(t.id, 'Approved')}
                  className="px-3 py-1.5 rounded-lg bg-[#14532D] text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
                >
                  Supervisor Approve
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Assign Daily Task</h3>
            <div className="space-y-3 text-sm">
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Task Description" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <div className="grid grid-cols-2 gap-3">
                <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="rounded-lg border border-slate-200 px-3 py-2">
                  {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="">Any Barn / Pond</option>
                  {locations.filter((l) => l.farmId === farmId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Feeding">Feeding Animals</option>
                  <option value="Barn Cleaning">Barn Cleaning</option>
                  <option value="Water Check">Water Check</option>
                  <option value="Inspection">Livestock Inspection</option>
                  <option value="Production Log">Record Production</option>
                  <option value="Treatment">Scheduled Treatment</option>
                </select>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="">Assign Employee...</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} ({e.roleTitle})</option>)}
              </select>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Assign Task</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
