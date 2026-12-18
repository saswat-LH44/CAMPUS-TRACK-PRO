import React, { useState, useEffect } from 'react';
import { Bus, UserCheck, Compass, ShieldAlert, Wifi } from 'lucide-react';
import { StudentPortal } from './pages/StudentPortal';
import { DriverPortal } from './pages/DriverPortal';
import { AdminPortal } from './pages/AdminPortal';
import { AiAssistant } from './components/AiAssistant';
import { socket } from './services/socket';

export const App: React.FC = () => {
  const [role, setRole] = useState<'STUDENT' | 'DRIVER' | 'ADMIN'>('STUDENT');
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onDisconnect);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Enterprise Header */}
      <header className="sticky top-0 z-30 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <Bus className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-white">
                  CampusTrack <span className="text-indigo-400">Pro</span>
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-slate-900 border border-slate-700 text-slate-300">
                  <Wifi className={`w-3 h-3 ${connected ? 'text-emerald-400' : 'text-rose-400'}`} />
                  {connected ? 'Socket.IO Live' : 'Reconnecting'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Real-Time College Bus Telemetry · PostGIS & Ollama AI Ecosystem
              </p>
            </div>
          </div>

          {/* Role Switcher (Student / Driver / Admin) */}
          <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setRole('STUDENT')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                role === 'STUDENT'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" /> Student Portal
            </button>
            <button
              onClick={() => setRole('DRIVER')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                role === 'DRIVER'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" /> Driver Console
            </button>
            <button
              onClick={() => setRole('ADMIN')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                role === 'ADMIN'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Admin Command
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {role === 'STUDENT' && <StudentPortal />}
        {/* Keep DriverPortal mounted while hidden so active GPS/simulation keeps streaming when switching portals in one tab */}
        <div className={role === 'DRIVER' ? '' : 'hidden'}>
          <DriverPortal />
        </div>
        {role === 'ADMIN' && <AdminPortal />}
      </main>

      {/* Floating Ollama Gemma 4 AI Assistant */}
      <AiAssistant />
    </div>
  );
};

export default App;
