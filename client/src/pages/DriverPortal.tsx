import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Radio, Play, Square, Compass, Gauge, Cpu, Navigation2 } from 'lucide-react';
import { socket, API_URL, BusData, RouteData } from '../services/socket';

const FALLBACK_LOOP_COORDS = [
  { lat: 20.2961, lng: 85.8245 },
  { lat: 20.2989, lng: 85.8215 },
  { lat: 20.3015, lng: 85.8190 },
  { lat: 20.3042, lng: 85.8175 },
  { lat: 20.3060, lng: 85.8165 },
  { lat: 20.3102, lng: 85.8140 },
  { lat: 20.3145, lng: 85.8110 }
];

const buildRouteWaypoints = (route?: RouteData): Array<{ lat: number; lng: number }> => {
  if (!route || !route.stops || route.stops.length < 2) {
    return FALLBACK_LOOP_COORDS;
  }

  const ordered = [...route.stops].sort((a, b) => a.stopOrder - b.stopOrder);
  const points: Array<{ lat: number; lng: number }> = [];

  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    points.push({ lat: a.latitude, lng: a.longitude });
    // Add midpoint between consecutive stops for smooth live tracking
    points.push({
      lat: (a.latitude + b.latitude) / 2,
      lng: (a.longitude + b.longitude) / 2
    });
  }
  const last = ordered[ordered.length - 1];
  points.push({ lat: last.latitude, lng: last.longitude });
  return points;
};

export const DriverPortal: React.FC = () => {
  const [buses, setBuses] = useState<BusData[]>([]);
  const [routes, setRoutes] = useState<RouteData[]>([]);
  const [busId, setBusId] = useState('bus-01');
  const [routeId, setRouteId] = useState('route-101');
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [packetsSent, setPacketsSent] = useState(0);
  const [telemetry, setTelemetry] = useState({
    lat: 20.3015,
    lng: 85.8190,
    speed: 0
  });

  const watchIdRef = useRef<number | null>(null);
  const simIntervalRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const busIdRef = useRef(busId);
  const routeIdRef = useRef(routeId);
  const routesRef = useRef(routes);

  useEffect(() => {
    busIdRef.current = busId;
  }, [busId]);

  useEffect(() => {
    routeIdRef.current = routeId;
  }, [routeId]);

  useEffect(() => {
    routesRef.current = routes;
  }, [routes]);

  const fetchFleet = useCallback(() => {
    fetch(`${API_URL}/api/routes`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.buses)) {
          setBuses(data.buses);
          if (data.buses.length > 0 && !data.buses.some((b: BusData) => b.id === busIdRef.current)) {
            setBusId(data.buses[0].id);
            setRouteId(data.buses[0].routeId);
          }
        }
        if (Array.isArray(data.routes)) {
          setRoutes(data.routes);
          if (data.routes.length > 0 && !data.routes.some((r: RouteData) => r.id === routeIdRef.current)) {
            setRouteId(data.routes[0].id);
          }
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    fetchFleet();
    socket.on('fleet:updated', fetchFleet);
    socket.on('connect', fetchFleet);
    return () => {
      socket.off('fleet:updated', fetchFleet);
      socket.off('connect', fetchFleet);
    };
  }, [fetchFleet]);

  const clearTimers = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (simIntervalRef.current !== null) {
      clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
  }, []);

  const toggleTripStatus = useCallback(async (active: boolean) => {
    try {
      await fetch(`${API_URL}/api/trips/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          busId: busIdRef.current,
          routeId: routeIdRef.current,
          isActive: active
        })
      });
    } catch {
      // Ignore network errors while offline; socket reconnect will resync
    }
  }, []);

  const emitCoordinates = useCallback((lat: number, lng: number, speed: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const safeSpeed = Number.isFinite(speed) && speed >= 0 ? Math.round(speed) : 0;

    setTelemetry({ lat, lng, speed: safeSpeed });
    setPacketsSent((c) => c + 1);
    socket.emit('driver:location_update', {
      busId: busIdRef.current,
      routeId: routeIdRef.current,
      lat,
      lng,
      speed: safeSpeed
    });
  }, []);

  const startSimulationLoop = useCallback(() => {
    clearTimers();
    setIsTransmitting(true);
    setIsSimulating(true);
    toggleTripStatus(true);

    const emitNextPoint = () => {
      const activeRoute = routesRef.current.find((r) => r.id === routeIdRef.current);
      const coords = buildRouteWaypoints(activeRoute);
      const point = coords[stepRef.current % coords.length];
      stepRef.current = (stepRef.current + 1) % coords.length;

      const jitterLat = point.lat + (Math.random() - 0.5) * 0.0006;
      const jitterLng = point.lng + (Math.random() - 0.5) * 0.0006;
      const simSpeed = Math.floor(28 + Math.random() * 18);
      emitCoordinates(jitterLat, jitterLng, simSpeed);
    };

    // Emit first packet immediately so UI reacts without a 2-second delay
    emitNextPoint();
    simIntervalRef.current = window.setInterval(emitNextPoint, 2000);
  }, [clearTimers, emitCoordinates, toggleTripStatus]);

  const startHardwareGps = async () => {
    clearTimers();
    setIsTransmitting(true);
    setIsSimulating(false);
    await toggleTripStatus(true);

    if ('geolocation' in navigator && window.isSecureContext) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const speedKmh =
            pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
              ? Math.max(0, Math.round(pos.coords.speed * 3.6))
              : 0;
          emitCoordinates(pos.coords.latitude, pos.coords.longitude, speedKmh);
        },
        () => {
          // Automatic fallback if browser denies GPS or has no hardware GPS lock
          startSimulationLoop();
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    } else {
      startSimulationLoop();
    }
  };

  const stopAllStreams = async () => {
    clearTimers();
    setIsTransmitting(false);
    setIsSimulating(false);
    setTelemetry((prev) => ({ ...prev, speed: 0 }));
    await toggleTripStatus(false);
  };

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const handleBusChange = (newBusId: string) => {
    setBusId(newBusId);
    const matched = buses.find((b) => b.id === newBusId);
    if (matched) {
      setRouteId(matched.routeId);
      if (Number.isFinite(matched.currentLat) && Number.isFinite(matched.currentLng)) {
        setTelemetry({
          lat: matched.currentLat,
          lng: matched.currentLng,
          speed: matched.speed || 0
        });
      }
      stepRef.current = 0;
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
              <Navigation2 className="w-6 h-6 text-indigo-400" />
              Driver Telemetry Dispatch Console
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Streams live GPS coordinates via Socket.IO to subscribed students and fleet admins
            </p>
          </div>
          <span
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 border ${
              isTransmitting
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isTransmitting ? 'bg-emerald-400 animate-ping' : 'bg-slate-500'
              }`}
            />
            {isTransmitting ? (isSimulating ? 'SIMULATED GPS LIVE' : 'LIVE GPS BROADCASTING') : 'STANDBY MODE'}
          </span>
        </div>

        {/* Bus & Route Assignment */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-6">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Select Assigned Bus
            </label>
            <select
              value={busId}
              onChange={(e) => handleBusChange(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white"
            >
              {buses.length > 0 ? (
                buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.busNumber} · {b.plateNumber}
                  </option>
                ))
              ) : (
                <>
                  <option value="bus-01">CT-101 (Athena) · OD-02-CT-1010</option>
                  <option value="bus-02">CT-204 (Voyager) · OD-02-CT-2040</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Assigned Campus Route
            </label>
            <select
              value={routeId}
              onChange={(e) => {
                setRouteId(e.target.value);
                stepRef.current = 0;
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white"
            >
              {routes.length > 0 ? (
                routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))
              ) : (
                <>
                  <option value="route-101">Route A - Main Gate to Hostels</option>
                  <option value="route-102">Route B - Railway Station Express</option>
                </>
              )}
            </select>
          </div>
        </div>

        {/* Telemetry Readout Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-indigo-400" /> Latitude
            </span>
            <p className="text-lg font-mono font-bold text-white mt-1">
              {telemetry.lat.toFixed(5)}°
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-indigo-400" /> Longitude
            </span>
            <p className="text-lg font-mono font-bold text-white mt-1">
              {telemetry.lng.toFixed(5)}°
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-emerald-400" /> Speed
            </span>
            <p className="text-lg font-mono font-bold text-emerald-400 mt-1">
              {telemetry.speed} km/h
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Radio className="w-3.5 h-3.5 text-violet-400" /> Packets Sent
            </span>
            <p className="text-lg font-mono font-bold text-violet-400 mt-1">{packetsSent}</p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={startHardwareGps}
            disabled={isTransmitting && !isSimulating}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm transition shadow-lg shadow-emerald-600/20"
          >
            <Play className="w-4 h-4" /> Start Trip (Hardware GPS)
          </button>

          <button
            onClick={startSimulationLoop}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition shadow-lg shadow-indigo-600/20"
          >
            <Cpu className="w-4 h-4" /> Simulate Campus Loop (2s)
          </button>

          <button
            onClick={stopAllStreams}
            disabled={!isTransmitting}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold text-sm transition"
          >
            <Square className="w-4 h-4" /> End Trip
          </button>
        </div>
      </div>
    </div>
  );
};
