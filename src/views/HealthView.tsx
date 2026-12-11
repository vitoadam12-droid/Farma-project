import React, { useEffect, useState } from 'react';
import { Plus, Stethoscope } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { AnimalBatch, AnimalRecord, SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface HealthRecord {
  id: number;
  farmId: number;
  animalId: number | null;
  batchId: number | null;
  recordType: string;
  symptoms: string;
  observationNotes: string;
  diseaseName: string;
  severity: string;
  treatmentPlan: string;
  medicationName: string;
  dosage: string;
  withdrawalDays: number;
  withdrawalEndDate: string | null;
  nextDueDate: string | null;
  veterinarianName: string;
  status: string;
  recordedDate: string;
}

export const HealthView: React.FC<{ session: SessionPayload; selectedFarmId: number | null }> = ({
  session,
  selectedFarmId,
}) => {
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [animals, setAnimals] = useState<AnimalRecord[]>([]);
  const [batches, setBatches] = useState<AnimalBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [farmId, setFarmId] = useState<number>(selectedFarmId || session.farms[0]?.id || 1);
  const [targetType, setTargetType] = useState<'individual' | 'batch'>('individual');
  const [targetId, setTargetId] = useState<string>('');
  const [recordType, setRecordType] = useState('Examination');
  const [severity, setSeverity] = useState('Routine');
  const [symptoms, setSymptoms] = useState('');
  const [observationNotes, setObservationNotes] = useState('');
  const [medicationName, setMedicationName] = useState('');
  const [dosage, setDosage] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');
  const [nextDueDate, setNextDueDate] = useState('');
  const [newHealthStatus, setNewHealthStatus] = useState('');

  const canCreate = session.permissions.health?.canCreate;

  const load = async () => {
    setLoading(true);
    try {
      const qs = selectedFarmId ? `?farmId=${selectedFarmId}` : '';
      const res = await authFetch(`/api/health-records${qs}`);
      if (res.ok) {
        const json = await res.json();
        setRecords(json.records || []);
        setAnimals(json.animals || []);
        setBatches(json.batches || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [selectedFarmId, session.activeCompany?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/health-records', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        animalId: targetType === 'individual' && targetId ? Number(targetId) : null,
        batchId: targetType === 'batch' && targetId ? Number(targetId) : null,
        recordType,
        severity,
        symptoms,
        observationNotes,
        medicationName,
        dosage,
        withdrawalDays: Number(withdrawalDays || 0),
        nextDueDate: nextDueDate || null,
        newHealthStatus: newHealthStatus || undefined,
      }),
    });
    if (res.ok) {
      setShowModal(false);
      setSymptoms('');
      setObservationNotes('');
      setMedicationName('');
      setDosage('');
      void load();
    }
  };

  const animalMap = new Map(animals.map((a) => [a.id, a]));
  const batchMap = new Map(batches.map((b) => [b.id, b]));

  const activeWithdrawals = records.filter((r) => r.withdrawalEndDate && r.withdrawalEndDate >= new Date().toISOString().slice(0, 10));
  const upcomingSchedules = records.filter((r) => r.nextDueDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Health &amp; Veterinary Oversight</h2>
          <p className="text-xs text-slate-500">
            Clinical observations, treatments, vaccination schedules &amp; withdrawal periods supporting veterinary judgment
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Veterinary Record</span>
          </button>
        )}
      </div>

      {/* Advisory Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Withdrawal Holds</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">{activeWithdrawals.length}</div>
          <div className="mt-1 text-xs text-slate-500">Verify milk/meat clearance prior to harvest</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Scheduled Follow-Ups / Vaccines</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">{upcomingSchedules.length}</div>
          <div className="mt-1 text-xs text-slate-500">Upcoming preventive &amp; clinical dates</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Clinical Policy</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
            <Stethoscope className="w-4 h-4 text-emerald-700" />
            <span>Vet Assessment Required</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Alerts assist veterinarians; no automated diagnosis</div>
        </div>
      </div>

      {/* Health Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading veterinary records...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Type &amp; Severity</th>
                  <th className="py-2.5 px-4 font-medium">Medication &amp; Dosage</th>
                  <th className="py-2.5 px-4 font-medium">Withdrawal / Next Due</th>
                  <th className="py-2.5 px-4 font-medium">Veterinarian</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => {
                  const subj = r.animalId
                    ? animalMap.get(r.animalId)?.name || `Animal #${r.animalId}`
                    : r.batchId
                      ? batchMap.get(r.batchId)?.name || `Batch #${r.batchId}`
                      : 'Farm-Wide';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{r.recordedDate}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div>{subj}</div>
                        <div className="text-xs text-slate-500 font-normal line-clamp-1">{r.observationNotes}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <div className="font-medium text-slate-800">{r.recordType}</div>
                        <StatusLabel status={r.severity} />
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        {r.medicationName ? `${r.medicationName} (${r.dosage})` : 'Observation only'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        {r.withdrawalEndDate ? `Withdraw til ${r.withdrawalEndDate}` : r.nextDueDate ? `Due ${r.nextDueDate}` : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">{r.veterinarianName}</td>
                      <td className="py-2.5 px-4">
                        <StatusLabel status={r.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-semibold text-slate-900">Log Veterinary Examination / Treatment</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={recordType} onChange={(e) => setRecordType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                <option value="Examination">Examination</option>
                <option value="Treatment">Treatment</option>
                <option value="Vaccination">Vaccination</option>
                <option value="Deworming">Deworming</option>
                <option value="Vitamin">Vitamin Administration</option>
                <option value="Quarantine">Quarantine</option>
              </select>
              <select value={targetType} onChange={(e) => { setTargetType(e.target.value as 'individual' | 'batch'); setTargetId(''); }} className="rounded-lg border border-slate-200 px-3 py-2">
                <option value="individual">Individual Animal</option>
                <option value="batch">Group / Batch</option>
              </select>
              <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                <option value="">Select Subject...</option>
                {targetType === 'individual'
                  ? animals.map((a) => <option key={a.id} value={a.id}>{a.tagCode} · {a.name}</option>)
                  : batches.map((b) => <option key={b.id} value={b.id}>{b.batchCode} · {b.name}</option>)}
              </select>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                <option value="Routine">Routine</option>
                <option value="Moderate">Moderate</option>
                <option value="Critical">Critical</option>
              </select>
              <select value={newHealthStatus} onChange={(e) => setNewHealthStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2">
                <option value="">Keep Current Animal Status</option>
                <option value="Healthy">Set Healthy</option>
                <option value="Observation">Set Observation</option>
                <option value="Under Treatment">Set Under Treatment</option>
                <option value="Quarantine">Set Quarantine</option>
                <option value="Recovered">Set Recovered</option>
              </select>
              <input value={medicationName} onChange={(e) => setMedicationName(e.target.value)} placeholder="Medication / Vaccine Name" className="rounded-lg border border-slate-200 px-3 py-2" />
              <input value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="Dosage (e.g. 10 ml IM)" className="rounded-lg border border-slate-200 px-3 py-2" />
              <div>
                <label className="text-xs text-slate-500">Withdrawal Days</label>
                <input type="number" min="0" value={withdrawalDays} onChange={(e) => setWithdrawalDays(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Next Due Date</label>
                <input type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <input value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="Symptoms observed" className="col-span-2 rounded-lg border border-slate-200 px-3 py-2" />
              <textarea required rows={3} value={observationNotes} onChange={(e) => setObservationNotes(e.target.value)} placeholder="Veterinary observations, examination notes & prescription..." className="col-span-2 rounded-lg border border-slate-200 px-3 py-2" />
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
