import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Send,
  AlertTriangle,
  Sparkles,
  ShieldAlert,
  Bot,
  User,
  Copy,
  Check,
  Trash2,
  FileText,
  Activity,
  Building2,
  DoorOpen,
  DollarSign,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { aiService, opsService } from '../../services/api';

const CHAT_ERROR_TEXT = 'The AI assistant could not answer right now. Please try again.';
const ADMIN_NOTICE = 'AI chat is not set up for the admin role.';
const EMERGENCY_WORDS = ['chest', 'heart attack', 'breath', 'sweating', 'collapsed', 'unconscious', 'stroke', 'paralysis'];
const EMERGENCY_NOTE =
  'This may be an emergency. Do not wait. Call your local emergency number now, or go to the hospital Emergency desk. Tell the front desk or a nurse right away. This chat cannot replace care from a doctor.';

const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const firstText = (...values) => {
  for (const value of values) {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
};

const listFrom = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const fmtDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const toDoctorRow = (d) => ({
  name: firstText(d.fullName, d.full_name, d.name),
  dept: firstText(d.department, d.specialty),
  room: firstText(d.chamber, d.room)
});

const toBedRates = (beds) => {
  const seen = {};
  beds.forEach((b) => {
    const type = firstText(b.bedType, b.bed_type, b.type);
    const rate = b.dailyRate ?? b.daily_rate ?? b.rate;
    if (type && rate !== null && rate !== undefined && seen[type] === undefined) {
      seen[type] = Number(rate);
    }
  });
  return Object.entries(seen).map(([type, rate]) => ({ type, rate }));
};

const toLabRow = (r) => ({
  title: firstText(r.title, r.fileName, r.file_name) || 'Lab report',
  status: firstText(r.status) || 'Unknown',
  date: fmtDate(r.createdAt ?? r.created_at ?? r.date)
});

export default function AiAssistantPage() {
  const { currentRole, currentUserProfile, user, currentUser, activeRoleView } = useAuth();
  const activeUser = user || currentUser;

  const role = (
    activeRoleView ||
    currentRole ||
    activeUser?.role ||
    localStorage.getItem('hospital_role') ||
    'patient'
  ).toLowerCase();
  const isDoctor = role === 'doctor';
  const isReceptionist = role === 'receptionist';
  const isPatient = role === 'patient';
  const isAdmin = !isDoctor && !isReceptionist && !isPatient;

  const displayName = useMemo(
    () => firstText(currentUserProfile?.name, activeUser?.name, activeUser?.fullName),
    [currentUserProfile, activeUser]
  );
  const patientMrn = firstText(currentUserProfile?.mrn, activeUser?.mrn);

  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [toast, setToast] = useState(null);
  const [dutyDoctors, setDutyDoctors] = useState([]);
  const [bedRates, setBedRates] = useState([]);
  const [labReports, setLabReports] = useState([]);
  const chatBottomRef = useRef(null);

  // Live sidebar data from the backend. null means the request failed.
  const loadSidebar = useCallback(async () => {
    if (isReceptionist) {
      try {
        const res = await opsService.getDoctorsOnDuty();
        setDutyDoctors(listFrom(res).map(toDoctorRow).filter((d) => d.name));
      } catch {
        setDutyDoctors(null);
      }
      try {
        const res = await opsService.getBeds();
        setBedRates(toBedRates(listFrom(res)));
      } catch {
        setBedRates(null);
      }
    }
    if (isPatient && patientMrn) {
      try {
        const res = await aiService.getLabReports(patientMrn);
        setLabReports(listFrom(res).map(toLabRow));
      } catch {
        setLabReports(null);
      }
    }
  }, [isReceptionist, isPatient, patientMrn]);

  useEffect(() => {
    loadSidebar();
  }, [loadSidebar]);

  // Greeting uses only the real logged-in name. No invented data.
  useEffect(() => {
    const name = displayName ? ` ${displayName}` : '';
    let text;
    if (isAdmin) {
      text = ADMIN_NOTICE;
    } else if (isDoctor) {
      text = `Hello${name}. Ask me a clinical question.`;
    } else if (isReceptionist) {
      text = `Hello${name}. Ask me a front desk question about duty doctors, bed rates, token steps or intake rules.`;
    } else {
      text = `Hello${name}. Ask me about your health questions or your lab reports. If you feel unwell right now, get help first.`;
    }
    setMessages([{ id: 'init-1', sender: 'ai', timestamp: 'Just now', text, isEmergency: false }]);
  }, [isAdmin, isDoctor, isReceptionist, displayName]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const showToastNotification = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    showToastNotification('Copied to clipboard', 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const clearChat = () => {
    setMessages([
      {
        id: `clear-${Date.now()}`,
        sender: 'ai',
        timestamp: nowTime(),
        text: 'Chat cleared. Ask me a new question.',
        isEmergency: false
      }
    ]);
    showToastNotification('Chat transcript reset', 'info');
  };

  const exportTranscript = () => {
    const transcript = messages
      .map((m) => `[${m.timestamp}] ${m.sender === 'user' ? 'YOU' : 'AI'}: ${m.text}`)
      .join('\n\n');
    const blob = new Blob([transcript], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NobiCare_AI_Transcript_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToastNotification('Transcript exported successfully');
  };

  const sendMessage = async (textToSend) => {
    if (isAdmin || isTyping) return;
    const query = (typeof textToSend === 'string' ? textToSend : inputValue).trim();
    if (!query) return;

    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, sender: 'user', timestamp: nowTime(), text: query, isEmergency: false }
    ]);
    setInputValue('');

    const low = query.toLowerCase();
    if (EMERGENCY_WORDS.some((word) => low.includes(word))) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          timestamp: nowTime(),
          text: EMERGENCY_NOTE,
          isEmergency: true
        }
      ]);
      showToastNotification('Emergency words found. Get help now.', 'danger');
      return;
    }

    setIsTyping(true);
    let reply = '';
    try {
      const res = await aiService.copilotChat({ message: query });
      const body = res?.data ?? res;
      reply = typeof body?.reply === 'string' ? body.reply.trim() : '';
    } catch (err) {
      console.warn('AI chat request failed', err);
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        timestamp: nowTime(),
        text: reply || CHAT_ERROR_TEXT,
        isEmergency: false
      }
    ]);
    setIsTyping(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const getPromptChips = () => {
    if (isDoctor) {
      return [
        { label: 'Check a drug interaction', text: 'Check the interaction between two medicines I am considering' },
        { label: 'Draft a SOAP note', text: 'Help me draft a SOAP note structure for a clinic visit' },
        { label: 'Differential diagnosis', text: 'List a differential diagnosis for fever with joint pain' }
      ];
    }
    if (isReceptionist) {
      return [
        { label: 'Duty doctors today', text: 'Which doctors are on duty today and where are their rooms?' },
        { label: 'Bed tariffs', text: 'What are the current bed tariffs and daily room charges?' },
        { label: 'OPD token load', text: 'What is the OPD token queue load across departments?' },
        { label: 'Fast-track criteria', text: 'What are the criteria for fast-tracking emergency walk-in patients?' }
      ];
    }
    return [
      { label: 'Explain my latest lab report', text: 'Explain my latest lab report in simple words' },
      { label: 'Medicine side effects', text: 'What are common side effects of my medicines?' },
      { label: 'When to see a doctor', text: 'When should I see a doctor for a fever?' }
    ];
  };

  const inputPlaceholder = isAdmin
    ? ADMIN_NOTICE
    : isReceptionist
    ? 'Ask about duty rooms, bed tariffs, OPD tokens, or admission rules...'
    : isDoctor
    ? 'Ask a clinical question...'
    : 'Ask about your health or your lab reports...';

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden font-['Plus_Jakarta_Sans',sans-serif] bg-[#FAFAF8] p-6">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div
            className={`${
              toast.type === 'danger' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-[#0c1a30]' : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2.5 pointer-events-auto border border-white/20`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-120px)]">
        {/* Chat console */}
        <div className="lg:col-span-8 xl:col-span-9 bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col h-full min-w-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-600 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                {isReceptionist
                  ? 'Front Desk AI Assistant'
                  : isDoctor
                  ? 'Clinical AI Assistant'
                  : isPatient
                  ? 'Patient AI Assistant'
                  : 'AI Assistant'}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                onClick={loadSidebar}
                title="Refresh data"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline">Sync</span>
              </button>
              <button
                onClick={exportTranscript}
                title="Export Transcript"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span className="hidden sm:inline">Export</span>
              </button>
              <button
                onClick={clearChat}
                title="Clear Chat"
                className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            </div>
          </div>

          {/* Suggestions */}
          {!isAdmin && (
            <div className="py-2.5 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 whitespace-nowrap mr-1">
                Suggestions:
              </span>
              {getPromptChips().map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => sendMessage(chip.text)}
                  disabled={isTyping}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition cursor-pointer flex-shrink-0 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/60 disabled:opacity-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1 custom-scrollbar">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'ai' && (
                  <div className="w-8 h-8 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center flex-shrink-0 shadow-md">
                    <Bot className="w-4 h-4 text-rose-400" />
                  </div>
                )}

                <div
                  className={`relative group max-w-xl ${
                    msg.sender === 'user'
                      ? 'bg-rose-600 text-white p-3.5 rounded-2xl rounded-tr-none text-xs leading-relaxed shadow-xs'
                      : msg.isEmergency
                      ? 'bg-rose-50 border-2 border-rose-300 text-rose-950 p-4 rounded-2xl rounded-tl-none text-xs leading-relaxed'
                      : 'bg-slate-50 border border-slate-200/90 text-slate-800 p-4 rounded-2xl rounded-tl-none text-xs leading-relaxed shadow-xs'
                  }`}
                >
                  {msg.isEmergency && (
                    <div className="flex items-center gap-1.5 text-rose-600 font-extrabold text-[11px] uppercase tracking-wider mb-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Safety note</span>
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                  <div
                    className={`flex items-center justify-between gap-2 mt-2 pt-1 text-[10px] ${
                      msg.sender === 'user' ? 'text-rose-100' : 'text-slate-400'
                    }`}
                  >
                    <span className="tabular-nums">{msg.timestamp}</span>
                    <button
                      onClick={() => copyToClipboard(msg.text, msg.id)}
                      className="opacity-0 group-hover:opacity-100 transition p-1 hover:bg-black/10 rounded cursor-pointer"
                      title="Copy text"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                {msg.sender === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center flex-shrink-0 shadow-md">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {isTyping && (
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 text-rose-400" />
                </div>
                <div className="bg-slate-50 border border-slate-200 px-4 py-3 rounded-2xl rounded-tl-none text-xs flex items-center space-x-1.5 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce"></span>
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce [animation-delay:0.2s]"></span>
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce [animation-delay:0.4s]"></span>
                  <span className="text-[11px] font-bold text-slate-500 ml-2">Thinking...</span>
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Input */}
          <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isAdmin}
              placeholder={inputPlaceholder}
              className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 focus:outline-none focus:border-rose-600 focus:bg-white transition placeholder:text-slate-400 font-medium disabled:opacity-60"
            />
            <button
              onClick={() => sendMessage()}
              disabled={isAdmin || !inputValue.trim() || isTyping}
              className="px-6 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold rounded-2xl shadow-md shadow-rose-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <span>Send</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sidebar */}
        <div className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col gap-4 overflow-y-auto custom-scrollbar">
          {isReceptionist && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Building2 className="w-4 h-4 text-amber-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">Front Desk Data</h4>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <DoorOpen className="w-3.5 h-3.5 text-blue-600" />
                  <span>Duty Doctors</span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {dutyDoctors === null ? (
                    <p className="text-rose-600">Could not load duty doctors. Press Sync.</p>
                  ) : dutyDoctors.length === 0 ? (
                    <p className="text-slate-500">No data yet.</p>
                  ) : (
                    dutyDoctors.map((d, i) => (
                      <div key={i} className="bg-white p-2 rounded-xl border border-slate-100">
                        <span className="font-bold text-slate-800 block">{d.name}</span>
                        <span className="text-slate-500 text-[10px]">
                          {[d.room, d.dept].filter(Boolean).join(' • ') || '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="p-3 bg-emerald-50/40 rounded-2xl border border-emerald-100 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Bed Rates per Day</span>
                </div>
                <div className="space-y-1 text-[11px] text-slate-700">
                  {bedRates === null ? (
                    <p className="text-rose-600">Could not load bed rates. Press Sync.</p>
                  ) : bedRates.length === 0 ? (
                    <p className="text-slate-500">No data yet.</p>
                  ) : (
                    bedRates.map((b) => (
                      <div key={b.type} className="flex justify-between gap-2">
                        <span>{b.type}</span>
                        <strong className="tabular-nums">
                          {Number.isFinite(b.rate) ? `₹${b.rate.toLocaleString('en-IN')}` : '—'}
                        </strong>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {isPatient && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Activity className="w-4 h-4 text-rose-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">Your Record</h4>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Patient</span>
                  <span className="text-xs font-extrabold text-slate-900 truncate block">{displayName || '—'}</span>
                </div>
                {patientMrn && (
                  <span className="px-2 py-0.5 bg-rose-100 text-rose-700 text-[10px] font-bold tabular-nums rounded-md">
                    {patientMrn}
                  </span>
                )}
              </div>

              <div className="p-3 bg-blue-50/40 rounded-2xl border border-blue-100 space-y-2">
                <div className="text-xs font-bold text-slate-900">Latest Lab Reports</div>
                <div className="space-y-1.5 text-[11px]">
                  {labReports === null ? (
                    <p className="text-rose-600">Could not load lab reports. Press Sync.</p>
                  ) : labReports.length === 0 ? (
                    <p className="text-slate-500">No data yet.</p>
                  ) : (
                    labReports.slice(0, 3).map((r, i) => (
                      <div key={i} className="bg-white p-2 rounded-xl border border-slate-100">
                        <span className="font-bold text-slate-800 block">{r.title}</span>
                        <span className="text-slate-500 text-[10px]">
                          {r.status}
                          {r.date ? ` • ${r.date}` : ''}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-[11px] text-slate-500">
                Vitals and medicines are not connected to this page yet.
              </div>
            </div>
          )}

          {isDoctor && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">Clinical Assistant</h4>
              <p className="text-[11px] text-slate-600">Ask clinical questions in the chat.</p>
            </div>
          )}

          {isAdmin && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">AI Assistant</h4>
              <p className="text-[11px] text-slate-600">{ADMIN_NOTICE}</p>
            </div>
          )}

          <div className="bg-[#0c1a30] text-white rounded-3xl p-4 border border-slate-800 shadow-xs flex items-start gap-3">
            <div className="p-2 bg-rose-600/20 text-rose-400 rounded-xl">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h5 className="text-xs font-extrabold text-white uppercase tracking-wider">Safety</h5>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed font-normal">
                For emergency words, the chat shows a safety note only. AI answers do not replace orders from a clinician.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}