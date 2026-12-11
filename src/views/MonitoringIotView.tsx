import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play, Square, StepForward, Cpu, Plus, Sliders } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { FarmLocation, SessionPayload } from '../types/farma';
import { StatusLabel } from '../components/StatusLabel';

interface SensorDevice {
  id: number;
  farmId: number;
  locationId: number;
  deviceCode: string;
  name: string;
  deviceType: string;
  status: string;
  dataSource: string;
  minTemp: number;
  maxTemp: number;
  minHumidity: number;
  maxHumidity: number;
  maxAmmoniaPpm: number;
  maxCo2Ppm: number;
  minWaterDo: number;
  minPh: number;
  maxPh: number;
}

interface SensorReading {
  id: number;
  deviceId: number;
  temperatureC: number | null;
  humidityPct: number | null;
  ammoniaPpm: number | null;
  co2Ppm: number | null;
  waterPh: number | null;
  waterDoMgL: number | null;
  dataSource: string;
  recordedAt: string;
}

export const MonitoringIotView: React.FC<{
  session: SessionPayload;
  mode: 'monitoring' | 'iot';
  wsVersion: number;
}> = ({ session, mode, wsVersion }) => {
  const [devices, setDevices] = useState<SensorDevice[]>([]);
  const [locations, setLocations] = useState<FarmLocation[]>([]);
  const [readingsMap, setReadingsMap] = useState<Record<number, SensorReading[]>>({});
  const [simRunning, setSimRunning] = useState(session.simulatorRunning);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const [modal, setModal] = useState<'device' | 'threshold' | null>(null);
  const [farmId, setFarmId] = useState<number>(session.farms[0]?.id || 1);
  const [locId, setLocId] = useState<number>(0);
  const [devCode, setDevCode] = useState('');
  const [devName, setDevName] = useState('');
  const [devType, setDevType] = useState('Climate & THI Sensor');
  const [devSource, setDevSource] = useState('simulator');

  const [thMinTemp, setThMinTemp] = useState('18');
  const [thMaxTemp, setThMaxTemp] = useState('30');
  const [thMaxNh3, setThMaxNh3] = useState('20');
  const [thMinDo, setThMinDo] = useState('4.5');

  const canCreate = session.permissions.iot?.canCreate;
  const canEdit = session.permissions.monitoring?.canEdit;

  const load = async () => {
    try {
      const res = await authFetch('/api/iot/devices');
      if (res.ok) {
        const json = await res.json();
        setDevices(json.devices || []);
        setLocations(json.locations || []);
        setReadingsMap(json.readingsByDevice || {});
        setSimRunning(Boolean(json.simulatorRunning));
        if (json.devices?.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(json.devices[0].id);
        }
        if (json.locations?.length > 0 && !locId) {
          setLocId(json.locations[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [session.activeCompany?.id, wsVersion]);

  const toggleSimulator = async (action: 'start' | 'stop' | 'step') => {
    const res = await authFetch('/api/iot/simulator', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      const json = await res.json();
      setSimRunning(Boolean(json.simulatorRunning));
      if (action === 'step') void load();
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/iot/devices', {
      method: 'POST',
      body: JSON.stringify({
        farmId,
        locationId: locId,
        deviceCode: devCode,
        name: devName,
        deviceType: devType,
        dataSource: devSource,
      }),
    });
    if (res.ok) {
      setModal(null);
      setDevCode('');
      setDevName('');
      void load();
    }
  };

  const openThresholdModal = (d: SensorDevice) => {
    setSelectedDeviceId(d.id);
    setThMinTemp(String(d.minTemp));
    setThMaxTemp(String(d.maxTemp));
    setThMaxNh3(String(d.maxAmmoniaPpm));
    setThMinDo(String(d.minWaterDo));
    setModal('threshold');
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch(`/api/iot/devices/${selectedDeviceId}/thresholds`, {
      method: 'PATCH',
      body: JSON.stringify({
        minTemp: Number(thMinTemp),
        maxTemp: Number(thMaxTemp),
        maxAmmoniaPpm: Number(thMaxNh3),
        minWaterDo: Number(thMinDo),
      }),
    });
    if (res.ok) {
      setModal(null);
      void load();
    }
  };

  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const activeDevice = devices.find((d) => d.id === selectedDeviceId) || devices[0];
  const chartRows = (activeDevice ? readingsMap[activeDevice.id] || [] : []).map((r) => ({
    time: new Date(r.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    temp: r.temperatureC,
    humidity: r.humidityPct,
    ammonia: r.ammoniaPpm,
    waterDo: r.waterDoMgL,
    waterPh: r.waterPh,
  }));

  if (loading) return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'monitoring' ? 'Smart Barn & Aquaculture Telemetry' : 'IoT Device Registry & MQTT Bridge'}
          </h2>
          <p className="text-xs text-slate-500">
            Hardware API ingestion and clearly tagged simulator telemetry streams
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => void toggleSimulator(simRunning ? 'stop' : 'start')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer ${
                  simRunning
                    ? 'bg-amber-600 text-white hover:bg-amber-700'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {simRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-700" />}
                <span>{simRunning ? 'Stop IoT Simulator' : 'Start IoT Simulator'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleSimulator('step')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <StepForward className="w-3.5 h-3.5" />
                <span>Emit 1 Simulated Sample</span>
              </button>
            </>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => setModal('device')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#166534] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Sensor</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Data Source Disclosure Banner */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700">
          <Cpu className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            Telemetry Source Separation: Readings generated by the built-in test stream are tagged{' '}
            <strong className="font-mono">simulator</strong>. Physical MQTT/Gateway hardware sends payloads to{' '}
            <strong className="font-mono">POST /api/iot/ingest</strong> tagged <strong className="font-mono">hardware_mqtt_api</strong>.
          </span>
        </div>
        <span className={`font-medium ${simRunning ? 'text-amber-700' : 'text-slate-500'}`}>
          Simulator: {simRunning ? 'Running (6s interval)' : 'Paused'}
        </span>
      </div>

      {/* Interactive Chart for Selected Sensor */}
      {activeDevice && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{activeDevice.name}</h3>
              <p className="text-xs text-slate-500">
                {activeDevice.deviceCode} · {locMap.get(activeDevice.locationId) || 'Barn'} · Source:{' '}
                {activeDevice.dataSource === 'hardware_mqtt_api' ? 'Hardware API' : 'Simulated Telemetry'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={activeDevice.id}
                onChange={(e) => setSelectedDeviceId(Number(e.target.value))}
                className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.deviceCode})
                  </option>
                ))}
              </select>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openThresholdModal(activeDevice)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Thresholds</span>
                </button>
              )}
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Line type="monotone" dataKey="temp" name="Temp (°C)" stroke="#DC2626" strokeWidth={2} dot={false} />
                {activeDevice.deviceType.toLowerCase().includes('water') || activeDevice.deviceType.toLowerCase().includes('aqua') ? (
                  <>
                    <Line type="monotone" dataKey="waterDo" name="Dissolved O2 (mg/L)" stroke="#16A34A" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="waterPh" name="Water pH" stroke="#0284C7" strokeWidth={2} dot={false} />
                  </>
                ) : (
                  <>
                    <Line type="monotone" dataKey="humidity" name="Humidity (%)" stroke="#0284C7" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="ammonia" name="NH3 (ppm)" stroke="#D97706" strokeWidth={2} dot={false} />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Device Registry Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-900">
          Registered Environmental &amp; Aquaculture Sensors
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Device Code</th>
                <th className="py-2.5 px-4 font-medium">Name &amp; Type</th>
                <th className="py-2.5 px-4 font-medium">Location</th>
                <th className="py-2.5 px-4 font-medium">Telemetry Source</th>
                <th className="py-2.5 px-4 font-medium">Configured Limits</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {devices.map((d) => (
                <tr key={d.id} onClick={() => setSelectedDeviceId(d.id)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-800">{d.deviceCode}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{d.name}</div>
                    <div className="text-xs text-slate-500">{d.deviceType}</div>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{locMap.get(d.locationId) || '-'}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                    {d.dataSource === 'hardware_mqtt_api' ? 'Hardware API' : 'Simulator'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                    {d.minTemp}–{d.maxTemp}°C · NH3 &lt;{d.maxAmmoniaPpm}ppm · DO &gt;{d.minWaterDo}
                  </td>
                  <td className="py-2.5 px-4"><StatusLabel status={d.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal === 'device' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRegisterDevice} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Register IoT Sensor Node</h3>
            <div className="space-y-3 text-sm">
              <select value={farmId} onChange={(e) => setFarmId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {session.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={locId} onChange={(e) => setLocId(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                {locations.filter((l) => l.farmId === farmId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <input required value={devCode} onChange={(e) => setDevCode(e.target.value)} placeholder="Device Code (IOT-SBG-09)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <input required value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Sensor Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
              <select value={devType} onChange={(e) => setDevType(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="Climate & THI Sensor">Climate &amp; THI Sensor</option>
                <option value="Ammonia/CO2 & Temp Probe">Ammonia / CO2 &amp; Temp Probe</option>
                <option value="Aquaculture Water Buoy">Aquaculture Water Quality Buoy</option>
              </select>
              <select value={devSource} onChange={(e) => setDevSource(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="simulator">Simulated Telemetry Mode</option>
                <option value="hardware_mqtt_api">Physical Hardware (MQTT / HTTP API)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Register Sensor</button>
            </div>
          </form>
        </div>
      )}

      {modal === 'threshold' && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveThresholds} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Configure Sensor Alert Thresholds</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="text-xs text-slate-500">Min Temp (°C)</label>
                <input type="number" step="0.5" value={thMinTemp} onChange={(e) => setThMinTemp(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Max Temp (°C)</label>
                <input type="number" step="0.5" value={thMaxTemp} onChange={(e) => setThMaxTemp(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Max Ammonia (ppm)</label>
                <input type="number" step="1" value={thMaxNh3} onChange={(e) => setThMaxNh3(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Min Water DO (mg/L)</label>
                <input type="number" step="0.1" value={thMinDo} onChange={(e) => setThMinDo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#166534] rounded-lg">Save Thresholds</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
