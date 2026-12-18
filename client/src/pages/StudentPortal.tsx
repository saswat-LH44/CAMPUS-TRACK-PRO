import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { GoogleMap, useJsApiLoader, MarkerF } from '@react-google-maps/api';
import { Navigation, Clock, Search, Radio, Gauge } from 'lucide-react';
import { socket, API_URL, RouteData, BusData, BusTelemetry, RouteStop } from '../services/socket';

const MAP_CONTAINER_STYLE: React.CSSProperties = {
  width: '100%',
  height: '460px'
};

const formatTime = (iso?: string): string => {
  if (!iso) return '--:--:--';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '--:--:--' : d.toLocaleTimeString();
};

const getStopSvgPos = (index: number, total: number) => {
  const x = 70 + index * (560 / Math.max(1, total - 1));
  const y = index % 2 === 0 ? 185 - index * 22 : 105;
  return { x, y };
};

// Project real GPS (lat, lng) smoothly onto the active route's radar coordinates
const projectBusToRadar = (bus: BusData, stops: RouteStop[], idx: number): { x: number; y: number } => {
  if (!Number.isFinite(bus.currentLat) || !Number.isFinite(bus.currentLng) || stops.length < 2) {
    return { x: 180 + (idx % 4) * 110, y: 120 + (idx % 2) * 45 };
  }

  const ordered = [...stops].sort((a, b) => a.stopOrder - b.stopOrder);
  const start = ordered[0];
  const end = ordered[ordered.length - 1];

  const dLat = end.latitude - start.latitude;
  const dLng = end.longitude - start.longitude;
  const denom = dLat * dLat + dLng * dLng;

  let t = 0.5;
  if (denom > 1e-12) {
    t = ((bus.currentLat - start.latitude) * dLat + (bus.currentLng - start.longitude) * dLng) / denom;
    t = Math.max(0, Math.min(1, t));
  }

  const scaled = t * (ordered.length - 1);
  const segIdx = Math.min(ordered.length - 2, Math.floor(scaled));
  const localT = scaled - segIdx;
  const p1 = getStopSvgPos(segIdx, ordered.length);
  const p2 = getStopSvgPos(segIdx + 1, ordered.length);

  const x = Math.min(620, Math.max(80, p1.x + (p2.x - p1.x) * localT));
  const baseY = p1.y + (p2.y - p1.y) * localT;
  const y = Math.min(220, Math.max(55, baseY + (idx % 2 === 0 ? 0 : 28)));
  return { x, y };
};

// Mounts useJsApiLoader ONLY when a real API key exists, and falls back cleanly on auth/network errors
const GoogleMapsViewport: React.FC<{
  apiKey: string;
  center: { lat: number; lng: number };
  buses: BusData[];
  onFallback: (reason: string) => void;
}> = ({ apiKey, center, buses, onFallback }) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'campus-google-map',
    googleMapsApiKey: apiKey
  });

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    const previousHandler = win.gm_authFailure;
    win.gm_authFailure = () => {
      onFallback('Google Maps API key rejected (check key, Maps JS API & billing in Google Cloud)');
    };
    return () => {
      win.gm_authFailure = previousHandler;
    };
  }, [onFallback]);

  useEffect(() => {
    if (loadError) {
      onFallback('Google Maps script failed to load (check network or API key)');
    }
  }, [loadError, onFallback]);

  useEffect(() => {
    if (isLoaded) return;
    const timer = window.setTimeout(() => {
      onFallback('Google Maps timed out — switched to Telemetry Radar View');
    }, 8000);
    return () => clearTimeout(timer);
  }, [isLoaded, onFallback]);

  if (loadError) return null;

  if (!isLoaded) {
    return (
      <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
        Loading Google Maps Satellite Tiles...
      </div>
    );
  }

  return (
    <GoogleMap
      mapContainerStyle={MAP_CONTAINER_STYLE}
      center={center}
      zoom={14}
    >
      {buses
        .filter((b) => Number.isFinite(b.currentLat) && Number.isFinite(b.currentLng))
        .map((bus) => (
          <MarkerF
            key={bus.id}
            position={{ lat: bus.currentLat, lng: bus.currentLng }}
            title={`${bus.busNumber} (${bus.speed} km/h)`}
          />
        ))}
    </GoogleMap>
  );
};

export const StudentPortal: React.FC = () => {
  const [routes, setRoutes] = useState<RouteData[]>([]);
  const [buses, setBuses] = useState<BusData[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('route-101');
  const [searchQuery, setSearchQuery] = useState('');
  const [mapFallbackReason, setMapFallbackReason] = useState<string | null>(null);

  const googleMapsKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const useGoogleMap = Boolean(googleMapsKey) && !mapFallbackReason;

  const handleMapFallback = useCallback((reason: string) => {
    setMapFallbackReason(reason);
  }, []);

  const fetchFleet = useCallback(() => {
    fetch(`${API_URL}/api/routes`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.routes)) {
          setRoutes(data.routes);
          if (data.routes.length > 0) {
            setSelectedRouteId((prev) =>
              data.routes.some((r: RouteData) => r.id === prev) ? prev : data.routes[0].id
            );
          }
        }
        if (Array.isArray(data.buses)) setBuses(data.buses);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    fetchFleet();
    socket.on('fleet:updated', fetchFleet);
    return () => {
      socket.off('fleet:updated', fetchFleet);
    };
  }, [fetchFleet]);

  useEffect(() => {
    const subscribe = () => {
      socket.emit('student:subscribe_route', selectedRouteId);
      fetchFleet();
    };

    subscribe();

    const handleBroadcast = (payload: BusTelemetry) => {
      setBuses((prev) => {
        const exists = prev.some((bus) => bus.id === payload.busId);
        if (!exists) {
          fetchFleet();
          return prev;
        }
        return prev.map((bus) =>
          bus.id === payload.busId
            ? {
                ...bus,
                currentLat: payload.lat,
                currentLng: payload.lng,
                speed: payload.speed,
                routeId: payload.routeId || bus.routeId,
                isActive: payload.isActive ?? true,
                updatedAt: payload.timestamp
              }
            : bus
        );
      });
    };

    socket.on('bus:location_broadcast', handleBroadcast);
    socket.on('connect', subscribe);

    return () => {
      socket.off('bus:location_broadcast', handleBroadcast);
      socket.off('connect', subscribe);
      socket.emit('student:unsubscribe_route');
    };
  }, [selectedRouteId, fetchFleet]);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) || routes[0];
  const filteredRoutes = routes.filter(
    (r) =>
      r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.stops.some((s) => s.name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const routeBuses = useMemo(() => {
    if (!activeRoute) return buses;
    const matched = buses.filter((b) => b.routeId === activeRoute.id);
    return matched.length > 0 ? matched : buses;
  }, [buses, activeRoute]);

  const mapCenter = useMemo(() => {
    const primaryBus = routeBuses.find(
      (b) => Number.isFinite(b.currentLat) && Number.isFinite(b.currentLng)
    );
    if (primaryBus) {
      return { lat: primaryBus.currentLat, lng: primaryBus.currentLng };
    }
    if (activeRoute && activeRoute.stops.length > 0) {
      const mid = activeRoute.stops[Math.floor(activeRoute.stops.length / 2)];
      return { lat: mid.latitude, lng: mid.longitude };
    }
    return { lat: 20.3015, lng: 85.8190 };
  }, [routeBuses, activeRoute]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Sidebar: Route Search & Stop Timeline */}
      <div className="lg:col-span-4 space-y-5">
        <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl p-5 shadow-xl">
          <div className="relative mb-4">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campus routes or stops..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-2.5">
            {filteredRoutes.map((route) => {
              const isSelected = route.id === activeRoute?.id;
              const routeBus = buses.find((b) => b.routeId === route.id);
              return (
                <button
                  key={route.id}
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-indigo-600/15 border-indigo-500/60 shadow-lg shadow-indigo-500/10'
                      : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-white">{route.name}</span>
                    {routeBus && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                          routeBus.isActive
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            routeBus.isActive ? 'bg-emerald-400 animate-ping' : 'bg-slate-500'
                          }`}
                        />
                        {routeBus.isActive ? `${routeBus.speed} km/h` : 'Standby'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {route.startPoint} → {route.endPoint}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Route Stop Timeline */}
        {activeRoute && (
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-4 flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-400" />
              Stop Schedule & ETA
            </h3>
            <div className="relative pl-6 space-y-5 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-500/30">
              {activeRoute.stops.map((stop, idx) => (
                <div key={stop.id} className="relative">
                  <div
                    className={`absolute -left-[21px] top-1 w-3.5 h-3.5 rounded-full border-2 ${
                      idx === 0
                        ? 'bg-emerald-400 border-emerald-900'
                        : 'bg-indigo-500 border-slate-900'
                    }`}
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-200">{stop.name}</p>
                    <span className="text-xs font-mono text-indigo-300 bg-indigo-950/70 px-2 py-0.5 rounded border border-indigo-800/50">
                      +{stop.etaMins} min
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {stop.latitude.toFixed(4)}° N, {stop.longitude.toFixed(4)}° E
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Viewport: Live Map & Telemetry HUD */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Navigation className="w-5 h-5 text-indigo-400" />
                {activeRoute?.name || 'Live Campus Telemetry Map'}
              </h2>
              <p className="text-xs text-slate-400">
                Real-Time Socket.IO GPS Stream · Subscribed Room: route_{selectedRouteId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {routeBuses.map((b) => (
                <div
                  key={b.id}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2 text-xs"
                >
                  <Radio
                    className={`w-3.5 h-3.5 ${
                      b.isActive ? 'text-emerald-400 animate-pulse' : 'text-slate-500'
                    }`}
                  />
                  <span className="font-semibold text-white">{b.busNumber}</span>
                  <span className="text-slate-400 font-mono">
                    {Number.isFinite(b.currentLat) ? b.currentLat.toFixed(4) : '--'},{' '}
                    {Number.isFinite(b.currentLng) ? b.currentLng.toFixed(4) : '--'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Map Viewport: Uses Google Maps if API Key is provided, or Interactive Radar Map out-of-the-box */}
          <div className="h-[460px] w-full rounded-xl overflow-hidden border border-slate-800 relative bg-slate-950">
            {useGoogleMap ? (
              <GoogleMapsViewport
                apiKey={googleMapsKey}
                center={mapCenter}
                buses={routeBuses}
                onFallback={handleMapFallback}
              />
            ) : (
              /* Interactive SVG Campus Telemetry Radar Map (Works Offline & Without API Keys) */
              <div className="w-full h-full relative flex flex-col justify-between p-6 bg-[radial-gradient(circle_at_center,#1e1b4b_0%,#020617_100%)]">
                <div className="absolute inset-0 opacity-20 bg-[linear-gradient(to_right,#334155_1px,transparent_1px),linear-gradient(to_bottom,#334155_1px,transparent_1px)] bg-[size:36px_36px]" />

                <div className="relative z-10 flex justify-between items-start gap-2">
                  <span className="px-3 py-1 rounded-full text-xs font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    POSTGIS SPATIAL TELEMETRY RADAR VIEW
                  </span>
                  <span className="text-xs text-slate-400 font-mono text-right">
                    {mapFallbackReason || 'Add VITE_GOOGLE_MAPS_API_KEY in client/.env for Satellite Tiles'}
                  </span>
                </div>

                {/* Animated Route Line & Stop Nodes */}
                <svg className="w-full h-72 my-auto relative z-10" viewBox="0 0 700 260">
                  <path
                    d="M 70 200 Q 230 70, 360 140 T 630 60"
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth="4"
                    strokeDasharray="8 6"
                  />
                  {activeRoute?.stops.map((stop, index) => {
                    const { x, y } = getStopSvgPos(index, activeRoute.stops.length);
                    return (
                      <g key={stop.id} transform={`translate(${x}, ${y})`}>
                        <circle r="8" fill="#0f172a" stroke="#818cf8" strokeWidth="3" />
                        <text y="24" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="600">
                          {stop.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* Live Moving Bus Markers */}
                  {routeBuses.map((bus, idx) => {
                    const { x, y } = projectBusToRadar(bus, activeRoute?.stops || [], idx);
                    return (
                      <g key={bus.id} transform={`translate(${x}, ${y})`}>
                        {bus.isActive && (
                          <circle r="18" fill="rgba(16, 185, 129, 0.2)" className="animate-ping" />
                        )}
                        <circle
                          r="11"
                          fill={bus.isActive ? '#10b981' : '#64748b'}
                          stroke="#022c22"
                          strokeWidth="3"
                        />
                        <rect
                          x="-62"
                          y="-38"
                          width="124"
                          height="22"
                          rx="6"
                          fill="#0f172a"
                          stroke={bus.isActive ? '#10b981' : '#64748b'}
                        />
                        <text
                          y="-23"
                          textAnchor="middle"
                          fill={bus.isActive ? '#34d399' : '#94a3b8'}
                          fontSize="10"
                          fontWeight="bold"
                        >
                          {bus.busNumber} · {bus.speed}km/h
                        </text>
                      </g>
                    );
                  })}
                </svg>

                <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {routeBuses.map((bus) => (
                    <div
                      key={bus.id}
                      className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-bold text-white">{bus.busNumber}</p>
                        <p className="text-[11px] text-slate-400">Driver: {bus.driverName}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                          <Gauge className="w-3.5 h-3.5" /> {bus.speed} km/h
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {formatTime(bus.updatedAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
