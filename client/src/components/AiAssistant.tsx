import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Send, Bot, X, Cpu } from 'lucide-react';
import { API_URL } from '../services/socket';

export const AiAssistant: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai'; text: string; model?: string }>>([
    {
      role: 'ai',
      text: 'Hello! I am your CampusTrack Pro AI Assistant powered by Ollama (gemma4:12b). Ask me about live bus locations, speeds, or route stops!',
      model: 'gemma4:12b'
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  const askQuestion = async (promptText?: string) => {
    if (loading) return;
    const query = (promptText ?? input).trim();
    if (!query) return;

    setMessages((prev) => [...prev, { role: 'user', text: query }]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/api/ai/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query })
      });
      const data = await res.json().catch(() => ({}));
      const answerText =
        typeof data.answer === 'string' && data.answer.trim()
          ? data.answer
          : typeof data.error === 'string'
          ? data.error
          : `Server responded with status ${res.status}.`;

      setMessages((prev) => [...prev, { role: 'ai', text: answerText, model: data.model }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: `Unable to reach CampusTrack Pro backend server (${API_URL}).` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    'Where is Bus CT-101 right now?',
    'Which bus goes to North Hostel?',
    'Summarize active fleet speeds'
  ];

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-semibold shadow-2xl shadow-indigo-500/30 hover:scale-105 transition-transform border border-indigo-400/30"
      >
        <Sparkles className="w-5 h-5" />
        <span>Ask Gemma AI</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            className="fixed bottom-24 right-6 z-50 w-96 max-w-[calc(100vw-2rem)] bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[500px]"
          >
            <div className="p-4 bg-gradient-to-r from-indigo-900/60 to-violet-900/60 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-indigo-300">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">CampusTrack AI Copilot</h3>
                  <p className="text-xs text-indigo-300 flex items-center gap-1">
                    <Cpu className="w-3 h-3" /> Ollama Local LLM
                  </p>
                </div>
              </div>
              <button onClick={() => setIsOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-none'
                        : 'bg-slate-800/90 text-slate-200 border border-slate-700/70 rounded-bl-none'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.model && (
                      <span className="block mt-1 text-[10px] text-indigo-400 font-mono">
                        Model: {m.model}
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="text-xs text-indigo-400 animate-pulse font-mono px-2">
                  Gemma is analyzing live PostGIS telemetry...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="px-3 py-2 border-t border-slate-800/80 flex gap-1.5 overflow-x-auto">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  disabled={loading}
                  onClick={() => askQuestion(q)}
                  className="text-[11px] whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-800 hover:bg-indigo-950 disabled:opacity-40 text-slate-300 hover:text-indigo-300 border border-slate-700 transition"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askQuestion();
              }}
              className="p-3 border-t border-slate-800 flex gap-2 bg-slate-950/60"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about buses, routes, or ETAs..."
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white p-2.5 rounded-xl transition"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
