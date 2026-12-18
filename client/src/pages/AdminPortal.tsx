import React, { useEffect, useState, useCallback } from 'react';
import { Bus, Map, Activity, PlusCircle, ShieldCheck } from 'lucide-react';
import { socket, API_URL, BusData, RouteData, BusTelemetry } from '../services/socket';

const formatTime = (iso?: string): string => {
  if (!iso) return '--:--:--';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '--:--:--' : d.toLocaleTimeString();
};

export const AdminPortal: React.FC = () => {
  const [buses, setBuses] = useState<BusData[]>([]);
  const [routes, setRoutes] = useState<RouteData[]>([]);
  const [busNumber, setBusNumber] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [routeId, setRouteId] = useState('route-101');
  const [submitting, setSubmitting] = useState(false);

  const fetchFleet = useCallback(() => {
    fetch(`${API_URL}/api/routes`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.buses)) setBuses(data.buses);
        if (Array.isArray(data.routes)) {
          setRoutes(data.routes);
          if (data.routes.length > 0) {
            setRouteId((prev) =>
              data.routes.some((r: RouteData) => r.id === prev) ? prev : data.routes[0].id
            );
          }
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const subscribe = () => {
      socket.emit('admin:subscribe_fleet');
      fetchFleet();
    };

    subscribe();

    const handleUpdate = (payload: BusTelemetry) => {
      setBuses((prev) => {
        if (!prev.some((b) => b.id === payload.busId)) {
          fetchFleet();
          return prev;
        }
        return prev.map((b) =>
          b.id === payload.busId
            ? {
                ...b,
                currentLat: payload.lat,
                currentLng: payload.lng,
                speed: payload.speed,
                routeId: payload.routeId || b.routeId,
                isActive: payload.isActive ?? true,
                updatedAt: payload.timestamp
              }
            : b
        );
      });
    };

    socket.on('bus:location_broadcast', handleUpdate);
    socket.on('fleet:updated', fetchFleet);
    socket.on('connect', subscribe);

    return () => {
      socket.off('bus:location_broadcast', handleUpdate);
      socket.off('fleet:updated', fetchFleet);
      socket.off('connect', subscribe);
      socket.emit('admin:unsubscribe_fleet');
    };
  }, [fetchFleet]);

  const handleCreateBus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!busNumber.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/buses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          busNumber: busNumber.trim(),
          plateNumber: plateNumber.trim(),
          driverName: driverName.trim(),
          routeId,
          capacity: 50
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setBusNumber('');
      setPlateNumber('');
      setDriverName('');
      fetchFleet();
    } catch (err) {
      console.error('Failed to add bus:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Total Campus Fleet</p>
            <p className="text-2xl font-bold text-white mt-1">{buses.length} Buses</p>
          </div>
          <div className="p-3 rounded-xl bg-indigo-500/15 text-indigo-400">
            <Bus className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Active Transmitters</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1">
              {buses.filter((b) => b.isActive).length} Live
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-400">
            <Activity className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Active Campus Routes</p>
            <p className="text-2xl font-bold text-white mt-1">{routes.length} Corridors</p>
          </div>
          <div className="p-3 rounded-xl bg-violet-500/15 text-violet-400">
            <Map className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">RBAC Security</p>
            <p className="text-2xl font-bold text-indigo-300 mt-1">JWT Enforced</p>
          </div>
          <div className="p-3 rounded-xl bg-indigo-500/15 text-indigo-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Fleet Monitor Table */}
        <div className="lg:col-span-8 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl">
          <h3 className="text-base font-bold text-white mb-4">
            Live Fleet Telemetry Monitor (Room: admin_fleet_monitor)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <th className="py-3 px-3">Bus Number</th>
                  <th className="py-3 px-3">Driver</th>
                  <th className="py-3 px-3">Coordinates (Lat, Lng)</th>
                  <th className="py-3 px-3">Speed</th>
                  <th className="py-3 px-3">Last Heartbeat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {buses.map((bus) => (
                  <tr key={bus.id} className="hover:bg-slate-800/30">
                    <td className="py-3.5 px-3 font-semibold text-white">
                      {bus.busNumber}
                      <span className="block text-xs text-slate-500 font-mono">{bus.plateNumber}</span>
                    </td>
                    <td className="py-3.5 px-3 text-slate-300">{bus.driverName}</td>
                    <td className="py-3.5 px-3 font-mono text-xs text-indigo-300">
                      {Number.isFinite(bus.currentLat) ? bus.currentLat.toFixed(4) : '--'}° N,{' '}
                      {Number.isFinite(bus.currentLng) ? bus.currentLng.toFixed(4) : '--'}° E
                    </td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-mono border ${
                          bus.isActive
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {bus.isActive ? `${bus.speed} km/h` : 'Standby'}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-400 font-mono">
                      {formatTime(bus.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Register New Bus Form */}
        <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl">
          <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-indigo-400" />
            Dispatch New Campus Bus
          </h3>
          <form onSubmit={handleCreateBus} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Bus Callsign / Name</label>
              <input
                value={busNumber}
                onChange={(e) => setBusNumber(e.target.value)}
                placeholder="e.g., CT-305 (Orion)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">License Plate Number</label>
              <input
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="e.g., OD-02-CT-3050"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Assigned Driver Name</label>
              <input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="e.g., Suresh Nair"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Assign Route</label>
              <select
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={submitting || !busNumber.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-semibold text-sm transition shadow-lg shadow-indigo-600/20"
            >
              {submitting ? 'Adding Bus...' : 'Add Bus to Active Fleet'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
