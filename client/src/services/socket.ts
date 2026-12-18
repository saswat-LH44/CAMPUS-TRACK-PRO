import { io } from 'socket.io-client';

const getDefaultApiUrl = (): string => {
  if (typeof window !== 'undefined' && window.location.hostname) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${window.location.hostname}:5000`;
  }
  return 'http://localhost:5000';
};

export const API_URL = (import.meta.env.VITE_API_URL || getDefaultApiUrl()).replace(/\/$/, '');

export const socket = io(API_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000
});

export interface RouteStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  stopOrder: number;
  etaMins: number;
}

export interface BusData {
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

export interface RouteData {
  id: string;
  name: string;
  startPoint: string;
  endPoint: string;
  stops: RouteStop[];
  buses?: BusData[];
}

export interface BusTelemetry {
  busId: string;
  busNumber?: string;
  driverName?: string;
  routeId: string;
  lat: number;
  lng: number;
  speed: number;
  isActive?: boolean;
  timestamp: string;
}
