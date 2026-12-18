import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { authenticateJWT, requireRole, AuthRequest, VALID_ROLES, UserRole } from './middleware/auth';

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());

interface RouteStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  stopOrder: number;
  etaMins: number;
}

interface RouteItem {
  id: string;
  name: string;
  startPoint: string;
  endPoint: string;
  stops: RouteStop[];
}

interface BusItem {
  id: string;
  busNumber: string;
  plateNumber: string;
  capacity: number;
  isActive: boolean;
  currentLat: number;
  currentLng: number;
  speed: number;
  driverName: string;
  routeId: string;
  updatedAt: string;
}

// Pre-seeded Campus Fleet Data (Works immediately even before PostgreSQL is configured)
const fleetStore: { routes: RouteItem[]; buses: BusItem[] } = {
  routes: [
    {
      id: 'route-101',
      name: 'Route A - Main Gate to Engineering & Hostels',
      startPoint: 'City Center Terminal',
      endPoint: 'North Hostel Complex',
      stops: [
        { id: 's1', name: 'City Center Terminal', latitude: 20.2961, longitude: 85.8245, stopOrder: 1, etaMins: 0 },
        { id: 's2', name: 'Campus Main Gate', latitude: 20.3015, longitude: 85.8190, stopOrder: 2, etaMins: 6 },
        { id: 's3', name: 'Central Library & Admin Block', latitude: 20.3060, longitude: 85.8165, stopOrder: 3, etaMins: 11 },
        { id: 's4', name: 'Computer Science & AI Building', latitude: 20.3102, longitude: 85.8140, stopOrder: 4, etaMins: 15 },
        { id: 's5', name: 'North Hostel Complex', latitude: 20.3145, longitude: 85.8110, stopOrder: 5, etaMins: 20 }
      ]
    },
    {
      id: 'route-102',
      name: 'Route B - Railway Station Express Loop',
      startPoint: 'Railway Station Hub',
      endPoint: 'Sports Complex Arena',
      stops: [
        { id: 's6', name: 'Railway Station Hub', latitude: 20.2685, longitude: 85.8430, stopOrder: 1, etaMins: 0 },
        { id: 's7', name: 'Science & Research Park', latitude: 20.2840, longitude: 85.8320, stopOrder: 2, etaMins: 10 },
        { id: 's8', name: 'Medical Center & Auditorium', latitude: 20.2940, longitude: 85.8260, stopOrder: 3, etaMins: 16 },
        { id: 's9', name: 'Sports Complex Arena', latitude: 20.3020, longitude: 85.8210, stopOrder: 4, etaMins: 22 }
      ]
    }
  ],
  buses: [
    {
      id: 'bus-01',
      busNumber: 'CT-101 (Athena)',
      plateNumber: 'OD-02-CT-1010',
      capacity: 50,
      isActive: true,
      currentLat: 20.3015,
      currentLng: 85.8190,
      speed: 34,
      driverName: 'Rajesh Sharma',
      routeId: 'route-101',
      updatedAt: new Date().toISOString()
    },
    {
      id: 'bus-02',
      busNumber: 'CT-204 (Voyager)',
      plateNumber: 'OD-02-CT-2040',
      capacity: 45,
      isActive: true,
      currentLat: 20.2840,
      currentLng: 85.8320,
      speed: 41,
      driverName: 'Vikram Patel',
      routeId: 'route-102',
      updatedAt: new Date().toISOString()
    }
  ]
};

const getEnrichedFleet = () => ({
  routes: fleetStore.routes.map((route) => ({
    ...route,
    buses: fleetStore.buses.filter((b) => b.routeId === route.id)
  })),
  buses: fleetStore.buses
});

// 0. Health Check Endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    activeBuses: fleetStore.buses.filter((b) => b.isActive).length,
    totalBuses: fleetStore.buses.length,
    totalRoutes: fleetStore.routes.length,
    timestamp: new Date().toISOString()
  });
});

// 1. Auth Login Endpoint (Returns JWT + Role)
app.post('/api/auth/login', (req, res) => {
  const body = req.body || {};
  const rawEmail = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : 'student@campus.edu';
  const rawRole = typeof body.role === 'string' ? body.role.toUpperCase() : 'STUDENT';
  const role: UserRole = VALID_ROLES.includes(rawRole as UserRole) ? (rawRole as UserRole) : 'STUDENT';

  const secret = process.env.JWT_SECRET || 'campustrack_pro_super_secret_jwt_key_2026';
  const user = { id: `user-${Date.now()}`, name: rawEmail.split('@')[0] || 'campus', email: rawEmail, role };
  const token = jwt.sign(user, secret, { expiresIn: '24h' });
  res.json({ token, user });
});

// 2. Get All Routes, Stops & Active Buses
app.get('/api/routes', authenticateJWT, (_req, res) => {
  res.json(getEnrichedFleet());
});

// 3. Admin: Add New Bus
app.post('/api/buses', authenticateJWT, requireRole(['ADMIN']), (req, res) => {
  const { busNumber, plateNumber, capacity, driverName, routeId } = req.body || {};

  const trimmedBusNumber = typeof busNumber === 'string' ? busNumber.trim() : '';
  if (!trimmedBusNumber) {
    return res.status(400).json({ error: 'busNumber is required' });
  }

  const assignedRoute =
    fleetStore.routes.find((r) => r.id === routeId) || fleetStore.routes[0];
  const initialStop = assignedRoute?.stops[0];

  const parsedCapacity = Number(capacity);
  const newBus: BusItem = {
    id: `bus-${Date.now()}`,
    busNumber: trimmedBusNumber,
    plateNumber:
      typeof plateNumber === 'string' && plateNumber.trim()
        ? plateNumber.trim()
        : `OD-02-CT-${Math.floor(1000 + Math.random() * 9000)}`,
    capacity: Number.isFinite(parsedCapacity) && parsedCapacity > 0 ? parsedCapacity : 45,
    isActive: true,
    currentLat: initialStop ? initialStop.latitude : 20.2961,
    currentLng: initialStop ? initialStop.longitude : 85.8245,
    speed: 0,
    driverName:
      typeof driverName === 'string' && driverName.trim()
        ? driverName.trim()
        : 'Assigned Driver',
    routeId: assignedRoute ? assignedRoute.id : 'route-101',
    updatedAt: new Date().toISOString()
  };

  fleetStore.buses.push(newBus);
  io.emit('fleet:updated', getEnrichedFleet());
  res.status(201).json(newBus);
});

// 4. Admin: Create New Route
app.post('/api/routes', authenticateJWT, requireRole(['ADMIN']), (req, res) => {
  const { name, startPoint, endPoint, stops = [] } = req.body || {};

  if (
    typeof name !== 'string' || !name.trim() ||
    typeof startPoint !== 'string' || !startPoint.trim() ||
    typeof endPoint !== 'string' || !endPoint.trim()
  ) {
    return res.status(400).json({ error: 'name, startPoint, and endPoint are required' });
  }

  const validStops: RouteStop[] = Array.isArray(stops) && stops.length > 0
    ? stops.map((s: Partial<RouteStop>, idx: number) => ({
        id: typeof s.id === 'string' && s.id ? s.id : `s-${Date.now()}-${idx + 1}`,
        name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : `Stop ${idx + 1}`,
        latitude: Number.isFinite(Number(s.latitude)) ? Number(s.latitude) : 20.2961 + idx * 0.004,
        longitude: Number.isFinite(Number(s.longitude)) ? Number(s.longitude) : 85.8245 - idx * 0.003,
        stopOrder: Number.isFinite(Number(s.stopOrder)) ? Number(s.stopOrder) : idx + 1,
        etaMins: Number.isFinite(Number(s.etaMins)) ? Number(s.etaMins) : idx * 5
      }))
    : [
        { id: `s-${Date.now()}-1`, name: startPoint.trim(), latitude: 20.2961, longitude: 85.8245, stopOrder: 1, etaMins: 0 },
        { id: `s-${Date.now()}-2`, name: endPoint.trim(), latitude: 20.3102, longitude: 85.8140, stopOrder: 2, etaMins: 15 }
      ];

  const newRoute: RouteItem = {
    id: `route-${Date.now()}`,
    name: name.trim(),
    startPoint: startPoint.trim(),
    endPoint: endPoint.trim(),
    stops: validStops
  };

  fleetStore.routes.push(newRoute);
  io.emit('fleet:updated', getEnrichedFleet());
  res.status(201).json(newRoute);
});

// 5. Driver: Start / End Trip
app.post('/api/trips/toggle', authenticateJWT, requireRole(['DRIVER', 'ADMIN']), (req: AuthRequest, res) => {
  const { busId, isActive, routeId } = req.body || {};

  if (typeof busId !== 'string' || !busId.trim()) {
    return res.status(400).json({ error: 'busId is required' });
  }

  const bus = fleetStore.buses.find((b) => b.id === busId);
  if (!bus) {
    return res.status(404).json({ error: `Bus '${busId}' not found` });
  }

  const activeState = Boolean(isActive);
  bus.isActive = activeState;
  if (!activeState) {
    bus.speed = 0;
  }
  if (typeof routeId === 'string' && fleetStore.routes.some((r) => r.id === routeId)) {
    bus.routeId = routeId;
  }
  bus.updatedAt = new Date().toISOString();

  // Notify all dashboards immediately so Active Transmitters KPI and bus status stay in sync
  io.emit('fleet:updated', getEnrichedFleet());
  res.json({ message: activeState ? 'Trip started' : 'Trip ended', bus });
});

// 6. Ollama Local AI Assistant (gemma4:12b)
app.post('/api/ai/ask', async (req, res) => {
  const { question } = req.body || {};
  if (typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({ answer: 'Please enter a valid question about campus buses or routes.', model: 'Validation' });
  }

  const model = process.env.OLLAMA_MODEL || 'gemma4:12b';
  const ollamaUrl = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');

  const systemContext = `You are the CampusTrack Pro AI Transit Assistant.
Active Fleet Telemetry: ${JSON.stringify(fleetStore.buses)}
Campus Routes & Stops: ${JSON.stringify(fleetStore.routes)}
Provide a concise, helpful 2-3 sentence response with exact bus numbers, route names, and speeds.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(`${ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: `${systemContext}\n\nUser Question: ${question.trim()}`,
        stream: false
      }),
      signal: controller.signal
    });

    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const data = (await response.json()) as { response?: string };
    res.json({ answer: data.response?.trim() || 'No response generated.', model });
  } catch {
    // Intelligent fallback if Ollama is closed or times out during a quick demo
    const routeNames = new Map(fleetStore.routes.map((r) => [r.id, r.name]));
    const summary = fleetStore.buses
      .map((b) => {
        const routeLabel = routeNames.get(b.routeId) || b.routeId;
        return `${b.busNumber} (${b.isActive ? 'ACTIVE' : 'STANDBY'} at ${b.speed} km/h on ${routeLabel})`;
      })
      .join('; ');

    res.json({
      answer: `[Live Telemetry Summary]: Currently tracking ${fleetStore.buses.length} campus buses: ${summary}. (Start Ollama with '${model}' on ${ollamaUrl} for full LLM reasoning.)`,
      model: 'Telemetry Engine Fallback'
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

// 7. Socket.IO Real-Time Telemetry Server
io.on('connection', (socket) => {
  socket.emit('fleet:init', getEnrichedFleet());

  socket.on('student:subscribe_route', (routeId: string) => {
    if (typeof routeId !== 'string' || !routeId.trim()) return;
    // Leave prior route rooms to prevent duplicate deliveries across switches
    for (const room of socket.rooms) {
      if (room.startsWith('route_')) {
        socket.leave(room);
      }
    }
    socket.join(`route_${routeId}`);
  });

  socket.on('student:unsubscribe_route', () => {
    for (const room of socket.rooms) {
      if (room.startsWith('route_')) {
        socket.leave(room);
      }
    }
  });

  socket.on('admin:subscribe_fleet', () => {
    socket.join('admin_fleet_monitor');
  });

  socket.on('admin:unsubscribe_fleet', () => {
    socket.leave('admin_fleet_monitor');
  });

  socket.on('driver:location_update', (data: {
    busId: string;
    routeId: string;
    lat: number;
    lng: number;
    speed: number;
  }) => {
    if (!data || typeof data.busId !== 'string' || !data.busId.trim()) return;

    const lat = Number(data.lat);
    const lng = Number(data.lng);
    const rawSpeed = Number(data.speed);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return;
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return;
    const speed = Number.isFinite(rawSpeed) && rawSpeed >= 0 ? Math.round(rawSpeed) : 0;

    const bus = fleetStore.buses.find((b) => b.id === data.busId);
    const timestamp = new Date().toISOString();
    const previousRouteId = bus?.routeId;
    const previousActive = bus?.isActive;

    const requestedRouteValid =
      typeof data.routeId === 'string' && fleetStore.routes.some((r) => r.id === data.routeId);
    const effectiveRouteId = requestedRouteValid
      ? data.routeId
      : bus?.routeId || fleetStore.routes[0]?.id || 'route-101';

    if (bus) {
      bus.currentLat = lat;
      bus.currentLng = lng;
      bus.speed = speed;
      bus.isActive = true;
      bus.routeId = effectiveRouteId;
      bus.updatedAt = timestamp;
    }

    const payload = {
      busId: data.busId,
      routeId: effectiveRouteId,
      lat,
      lng,
      speed,
      isActive: true,
      busNumber: bus?.busNumber || data.busId,
      driverName: bus?.driverName || 'Campus Driver',
      timestamp
    };

    // Chained room emit guarantees each subscribed socket receives the packet ONCE (no duplicates)
    io.to(`route_${effectiveRouteId}`).to('admin_fleet_monitor').emit('bus:location_broadcast', payload);

    // If bus changed route or transitioned from standby to active, sync fleet metadata across portals
    if (bus && (previousRouteId !== effectiveRouteId || previousActive === false)) {
      io.emit('fleet:updated', getEnrichedFleet());
    }
  });
});

const PORT = Number(process.env.PORT) || 5000;
server.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(` CampusTrack Pro Server Live on http://localhost:${PORT}`);
  console.log(` Socket.IO Telemetry & Ollama (${process.env.OLLAMA_MODEL || 'gemma4:12b'}) Ready`);
  console.log(`====================================================`);
});
