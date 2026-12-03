import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  MessageSquare,
  Send,
  Stethoscope,
  Radio,
  User,
  Bed,
  Search,
  Ticket,
  Users,
  RefreshCw,
  Info,
  Bookmark,
  BookmarkCheck,
  Lock,
  Plus,
  X,
  Trash2,
} from 'lucide-react';
import { careService, errorMessage } from '../../services/careService';



const POLL_MS = 10000;
const ADMIN_ROLES = new Set(['admin']);
const OLD_LOCAL_KEYS = ['hospital_care_messages', 'hospital_care_threads'];



const QUICK_TEXT = {
  receptionist: [
    { label: 'Token verification', text: 'Please proceed to the front desk for token verification.' },
    { label: 'Request ID & insurance', text: 'Please present your ID and insurance card at the front desk.' },
  ],
  patient: [
    { label: 'Question about my care', text: 'I have a question about my care. Please call me when you are free.' },
    { label: 'Token status', text: 'Could you confirm the status of my token?' },
  ],
};



const ROLE_LABEL = {
  doctor: 'Doctor',
  receptionist: 'Front Desk',
  admin: 'Administrator',
  patient: 'Patient',
};



const ROLE_BADGE = {
  doctor: 'bg-blue-100 text-blue-800 border-blue-200',
  receptionist: 'bg-amber-100 text-amber-800 border-amber-200',
  admin: 'bg-purple-100 text-purple-800 border-purple-200',
  patient: 'bg-slate-100 text-slate-800 border-slate-200',
};



const TYPE_LABEL = {
  OPD: 'OPD token',
  WARD: 'Ward admission',
  STAFF: 'Direct staff channel',
};



// Filter chips for staff. The key matches title_role from the backend.
const ROLE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'patient', label: 'Patients' },
  { key: 'doctor', label: 'Doctors' },
  { key: 'admin', label: 'Admin' },
  { key: 'receptionist', label: 'Front Desk' },
];



const normaliseRole = (raw) => (raw || '').toLowerCase().trim().replace(/\s+/g, '_');



// The backend sends naive UTC times with microseconds. Make them parse as UTC.
const toDate = (iso) => {
  if (!iso) return null;
  let s = String(iso).replace(/(\.\d{3})\d+/, '$1');
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(s)) s += 'Z';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};



const fmtTime = (iso) => {
  const d = toDate(iso);
  return d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
};



const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });



// "MRN-008296" for patients, "ADM-001948 • Administrator" for staff.
const identityLine = (t) => {
  if (!t?.title_id) return '';
  const role = t.title_role && t.title_role !== 'patient' ? ROLE_LABEL[t.title_role] || t.title_role : '';
  return role ? `${t.title_id} • ${role}` : t.title_id;
};



export default function CareMessagesPage() {
  const { user, currentUser, activeRoleView, currentRole, currentUserProfile } = useAuth();
  const activeUser = user || currentUser;



  const role = normaliseRole(
    activeRoleView || currentRole || activeUser?.role || localStorage.getItem('hospital_role') || 'patient'
  );
  const isPatient = role === 'patient';
  const isDoctor = role === 'doctor';
  const isReceptionist = role === 'receptionist';
  const isAdmin = ADMIN_ROLES.has(role);
  const canDelete = isReceptionist || isAdmin;



  const myLabel =
    currentUserProfile?.name || activeUser?.full_name || activeUser?.name || ROLE_LABEL[role] || 'Staff';



  const pageTitle = isDoctor
    ? 'Doctor Caseload Messages'
    : isReceptionist
    ? 'Front Desk Messages'
    : isAdmin
    ? 'Staff Command Messages'
    : 'My Care Messages';



  const chips = isPatient ? QUICK_TEXT.patient : isReceptionist ? QUICK_TEXT.receptionist : [];



  const [threads, setThreads] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');
  const [lastSynced, setLastSynced] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toast, setToast] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [recipients, setRecipients] = useState([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [openingUserId, setOpeningUserId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);



  const selectedIdRef = useRef(null);
  const toastTimer = useRef(null);



  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);



  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);



  // Clear the old localStorage message store. Clinical messages live in the database now.
  useEffect(() => {
    OLD_LOCAL_KEYS.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore storage errors
      }
    });
  }, []);



  const loadThreads = useCallback(async () => {
    try {
      const list = await careService.listThreads();
      setThreads(Array.isArray(list) ? list : []);
      setListError('');
      setLastSynced(nowTime());
    } catch (err) {
      setListError(errorMessage(err, 'Could not load conversations. Check that the backend is running.'));
    } finally {
      setLoadingList(false);
    }
  }, []);



  const loadThread = useCallback(
    async (threadId) => {
      if (!threadId) return;
      try {
        const data = await careService.getThreadMessages(threadId);
        if (selectedIdRef.current !== threadId) return; // user switched threads meanwhile
        setDetail(data);
        // Read rule: the other side's messages clear once seen.
        // They stay on screen until the next refresh.
        if (data.messages.some((m) => !m.mine)) {
          await careService.markThreadRead(threadId).catch(() => null);
        }
      } catch (err) {
        if (selectedIdRef.current === threadId) {
          showToast(errorMessage(err, 'Could not load messages.'), 'danger');
        }
      }
    },
    [showToast]
  );



  // Switching threads: clear the old view, close any open delete prompt, and load the new one.
  useEffect(() => {
    selectedIdRef.current = selectedId;
    setDetail(null);
    setConfirmDelete(false);
    loadThread(selectedId);
  }, [selectedId, loadThread]);



  // First load of the thread list.
  useEffect(() => {
    loadThreads();
  }, [loadThreads]);



  // Live refresh every 10 seconds.
  useEffect(() => {
    const timer = setInterval(() => {
      loadThreads();
      if (selectedIdRef.current) loadThread(selectedIdRef.current);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [loadThreads, loadThread]);



  // Keep a valid selection. If the chosen thread is gone, pick the first one.
  useEffect(() => {
    if (loadingList) return;
    const stillThere = threads.some((t) => t.id === selectedId);
    if (!stillThere) setSelectedId(threads[0]?.id ?? null);
  }, [threads, selectedId, loadingList]);



  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      loadThreads(),
      selectedIdRef.current ? loadThread(selectedIdRef.current) : Promise.resolve(),
    ]);
    setIsRefreshing(false);
  };



  const visibleThreads = useMemo(() => {
    const byRole =
      roleFilter === 'all' ? threads : threads.filter((t) => (t.title_role || 'patient') === roleFilter);
    const q = search.toLowerCase().trim();
    if (!q) return byRole;
    return byRole.filter((t) =>
      [t.title, t.title_id, t.subtitle, t.patient_mrn].some((v) => v?.toLowerCase().includes(q))
    );
  }, [threads, search, roleFilter]);



  const selectedSummary = threads.find((t) => t.id === selectedId) || null;
  const thread = detail?.thread || selectedSummary;



  // Delete is offered only on closed patient chats (OPD or ward), never on direct staff channels.
  const showDelete =
    canDelete && !!thread && thread.is_closed && thread.thread_type !== 'STAFF';



  const handleSend = async (e) => {
    e.preventDefault();
    const text = inputMessage.trim();
    if (!text || !detail || detail.thread.is_closed || isSending) return;


    const threadId = detail.thread.id;
    setIsSending(true);
    try {
      const sent = await careService.sendMessage(threadId, text);
      if (selectedIdRef.current === threadId) {
        setDetail((prev) =>
          prev && prev.thread.id === threadId ? { ...prev, messages: [...prev.messages, sent] } : prev
        );
        setInputMessage('');
      }
      loadThreads();
    } catch (err) {
      showToast(errorMessage(err, 'Message was not sent.'), 'danger');
    } finally {
      setIsSending(false);
    }
  };



  const handleSave = async (msg) => {
    if (savingId) return;
    setSavingId(msg.id);
    try {
      const updated = await careService.saveMessage(msg.id);
      setDetail((prev) =>
        prev
          ? { ...prev, messages: prev.messages.map((m) => (m.id === updated.id ? updated : m)) }
          : prev
      );
      showToast('Saved. It stays while this conversation is open.');
    } catch (err) {
      showToast(errorMessage(err, 'Could not save this message.'), 'danger');
    } finally {
      setSavingId(null);
    }
  };



  const handleDelete = async () => {
    if (!thread || deleting) return;
    setDeleting(true);
    try {
      await careService.deleteThread(thread.id);
      setConfirmDelete(false);
      setDetail(null);
      setSelectedId(null);
      await loadThreads();
      showToast('Closed chat deleted.');
    } catch (err) {
      showToast(errorMessage(err, 'Could not delete this chat.'), 'danger');
    } finally {
      setDeleting(false);
    }
  };



  const openNewChat = async () => {
    setShowNew(true);
    setRecipientsLoading(true);
    try {
      setRecipients(await careService.getStaffRecipients());
    } catch (err) {
      showToast(errorMessage(err, 'Could not load the staff list.'), 'danger');
      setShowNew(false);
    } finally {
      setRecipientsLoading(false);
    }
  };



  const startStaffChat = async (recipient) => {
    setOpeningUserId(recipient.user_id);
    try {
      const created = await careService.openStaffThread(recipient.user_id);
      setShowNew(false);
      await loadThreads();
      setSelectedId(created.id);
    } catch (err) {
      showToast(errorMessage(err, 'Could not open the conversation.'), 'danger');
    } finally {
      setOpeningUserId(null);
    }
  };



  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[calc(100vh-200px)] min-h-0 animate-in fade-in duration-200 font-['Plus_Jakarta_Sans',sans-serif] mx-6">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div
            className={`${
              toast.type === 'danger' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-[#0c1a30]' : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2.5 pointer-events-auto border border-white/20`}
          >
            <span className="w-2 h-2 rounded-full bg-white"></span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}



      {/* Header */}
      <div className="shrink-0 p-5 sm:p-6 border-b border-slate-100 bg-[#0c1a30] text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-rose-400 border border-white/10 shadow-xs">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-400 bg-rose-950/80 px-2.5 py-0.5 rounded-full border border-rose-800/80">
              Care Messages
            </span>
            <h2 className="text-xl font-extrabold text-white tracking-tight mt-0.5">{pageTitle}</h2>
          </div>
        </div>


        <div className="flex items-center gap-3">
          {!isPatient && (
            <button
              type="button"
              onClick={openNewChat}
              className="px-3 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New message</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl transition flex items-center gap-1.5 text-xs font-bold cursor-pointer disabled:opacity-60"
            title="Refresh conversations"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-rose-400' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <div className="text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Logged in as</span>
            <span className="text-xs font-extrabold text-white flex items-center gap-1.5 justify-end">
              <User className="w-3.5 h-3.5 text-rose-400" />
              {myLabel}
              <span className="px-2 py-0.5 bg-rose-500/20 text-rose-300 text-[10px] rounded-md font-bold uppercase">
                {ROLE_LABEL[role] || role}
              </span>
            </span>
          </div>
        </div>
      </div>


      {listError && (
        <div className="shrink-0 px-6 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-bold text-amber-800">
          {listError}
        </div>
      )}


      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 md:grid-rows-1 overflow-hidden">
        {/* Left: thread list */}
        <div className="md:col-span-4 min-h-0 border-r border-slate-100 flex flex-col bg-slate-50/50">
          <div className="shrink-0 p-4 border-b border-slate-100 bg-white space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search name, MRN or staff ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 transition"
              />
            </div>
            {!isPatient && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {ROLE_FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setRoleFilter(f.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer border ${
                      roleFilter === f.key
                        ? 'bg-[#0c1a30] text-white border-[#0c1a30]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>


          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            <div className="px-2 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Conversations</span>
              <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums">
                {visibleThreads.length}
              </span>
            </div>


            {loadingList ? (
              <div className="p-6 text-center text-xs text-slate-400 font-semibold">Loading conversations...</div>
            ) : visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 font-semibold">
                {isPatient
                  ? 'No care conversation is open for you today. One opens when you have a token or are admitted.'
                  : roleFilter !== 'all'
                  ? `No ${ROLE_FILTERS.find((f) => f.key === roleFilter)?.label.toLowerCase()} conversations.`
                  : 'No conversations yet.'}
              </div>
            ) : (
              visibleThreads.map((t) => {
                const isSelected = t.id === selectedId;
                const Icon = t.thread_type === 'OPD' ? Ticket : t.thread_type === 'WARD' ? Bed : Users;
                const iconColor =
                  t.thread_type === 'OPD'
                    ? 'text-amber-600'
                    : t.thread_type === 'WARD'
                    ? 'text-blue-600'
                    : 'text-purple-600';
                const listTitle = isPatient ? 'Care team' : t.title;


                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-white border-rose-600 shadow-md shadow-rose-600/10 ring-2 ring-rose-600/10'
                        : 'bg-white border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${iconColor}`} />
                        <span className="truncate">{listTitle}</span>
                      </h4>
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums shrink-0">
                        {fmtTime(t.last_activity_at)}
                      </span>
                    </div>
                    {!isPatient && identityLine(t) && (
                      <p className="text-[10px] font-bold text-slate-500 tabular-nums mb-1 truncate">
                        {identityLine(t)}
                      </p>
                    )}
                    <p className="text-[11px] font-semibold text-slate-500 line-clamp-1 mb-2">{t.subtitle}</p>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {TYPE_LABEL[t.thread_type] || t.thread_type}
                      </span>
                      {t.is_closed && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          Closed
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>


        {/* Right: conversation */}
        {thread ? (
          <div className="md:col-span-8 min-h-0 flex flex-col bg-white">
            <div className="shrink-0 p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/70">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center shrink-0">
                  <Stethoscope className="w-5 h-5 text-rose-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                    {isPatient ? 'Your care team' : thread.title}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      {TYPE_LABEL[thread.thread_type] || thread.thread_type}
                    </span>
                    {thread.is_closed && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                        Closed
                      </span>
                    )}
                  </h3>
                  {!isPatient && identityLine(thread) && (
                    <p className="text-[11px] font-bold text-slate-600 tabular-nums truncate">
                      {identityLine(thread)}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 font-medium truncate">{thread.subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                {showDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-2 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete chat</span>
                  </button>
                )}
                <div className="hidden sm:block text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Live</span>
                  <span className="text-xs font-bold text-emerald-600 flex items-center gap-1 justify-end">
                    <Radio className="w-3 h-3" />
                    {lastSynced ? `Synced ${lastSynced}` : 'Not synced yet'}
                  </span>
                </div>
              </div>
            </div>


            {confirmDelete && showDelete && (
              <div className="shrink-0 px-5 py-3 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-bold text-rose-800">
                  Delete this closed chat and all its messages permanently? This is logged and cannot be undone.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {deleting ? 'Deleting...' : 'Yes, delete'}
                  </button>
                </div>
              </div>
            )}


            <div className="flex-1 min-h-0 p-5 sm:p-6 overflow-y-auto space-y-4 bg-slate-50/40 custom-scrollbar">
              {!detail ? (
                <div className="text-center text-xs text-slate-400 font-semibold pt-8">Loading messages...</div>
              ) : detail.messages.length === 0 ? (
                <div className="text-center text-xs text-slate-400 font-semibold pt-8">No messages yet.</div>
              ) : (
                detail.messages.map((msg) => (
                  <div key={msg.id} className={`flex flex-col ${msg.mine ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-center gap-2 mb-1 px-1 flex-wrap">
                      <span className="text-[11px] font-bold text-slate-700">
                        {msg.mine ? 'You' : msg.sender_name}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded border ${
                          ROLE_BADGE[msg.sender_role] || ROLE_BADGE.patient
                        }`}
                      >
                        {ROLE_LABEL[msg.sender_role] || msg.sender_role}
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">{fmtTime(msg.created_at)}</span>
                    </div>
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-xs font-medium leading-relaxed shadow-xs whitespace-pre-wrap break-words ${
                        msg.mine
                          ? 'bg-rose-600 text-white rounded-tr-xs'
                          : 'bg-white text-slate-800 border border-slate-200/80 rounded-tl-xs'
                      }`}
                    >
                      {msg.body}
                    </div>
                    <div className="mt-1 px-1 flex items-center gap-2 text-[10px] font-bold">
                      {msg.is_saved ? (
                        <span className="flex items-center gap-1 text-emerald-700">
                          <BookmarkCheck className="w-3 h-3" /> Saved
                        </span>
                      ) : (
                        !thread.is_closed && (
                          <button
                            type="button"
                            onClick={() => handleSave(msg)}
                            disabled={savingId === msg.id}
                            className="flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            <Bookmark className="w-3 h-3" /> Save
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>


            {thread.is_closed ? (
              <div className="shrink-0 px-5 py-4 bg-slate-100 border-t border-slate-200 text-xs font-bold text-slate-500 flex items-center gap-2">
                <Lock className="w-4 h-4" />
                This conversation is closed. Messages are read-only.
              </div>
            ) : (
              <div className="shrink-0">
                {chips.length > 0 && (
                  <div className="px-5 py-2.5 bg-slate-100 border-t border-slate-200/60 flex items-center gap-2 overflow-x-auto text-[11px] whitespace-nowrap no-scrollbar">
                    <span className="text-slate-400 font-bold shrink-0">Quick Text:</span>
                    {chips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setInputMessage(chip.text)}
                        className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="px-4 pt-3 pb-1 bg-white border-t border-slate-100 flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                  <Info className="w-3 h-3 text-slate-400" />
                  Messages clear once the other side has read them. Saved messages stay while this conversation is
                  open. Unsaved messages are removed after 7 days.
                </div>
                <form onSubmit={handleSend} className="p-4 pt-2 bg-white flex items-center gap-3">
                  <input
                    type="text"
                    maxLength={1000}
                    placeholder="Type your message..."
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    disabled={!detail || isSending}
                    className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 transition disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!inputMessage.trim() || !detail || isSending}
                    className="px-5 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition flex items-center gap-2 cursor-pointer shadow-md shadow-rose-600/30"
                  >
                    <Send className="w-4 h-4" />
                    <span>{isSending ? 'Sending...' : 'Send'}</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        ) : (
          <div className="md:col-span-8 flex items-center justify-center p-12 text-slate-400 text-xs font-bold">
            {loadingList ? 'Loading...' : 'Select a conversation to view messages.'}
          </div>
        )}
      </div>


      {/* New direct staff message */}
      {showNew && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setShowNew(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Start a direct staff message</h3>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-96 overflow-y-auto space-y-2">
              {recipientsLoading && (
                <p className="p-4 text-center text-xs text-slate-400 font-semibold">Loading staff...</p>
              )}
              {!recipientsLoading && recipients.length === 0 && (
                <p className="p-4 text-center text-xs text-slate-400 font-semibold">
                  No staff members are available to message directly.
                </p>
              )}
              {recipients.map((r) => (
                <button
                  key={r.user_id}
                  type="button"
                  disabled={openingUserId === r.user_id}
                  onClick={() => startStaffChat(r)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-rose-600 hover:bg-rose-50/40 transition cursor-pointer disabled:opacity-60"
                >
                  <div className="text-xs font-extrabold text-slate-900">{r.full_name}</div>
                  <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {r.staff_or_mrn_id} • {ROLE_LABEL[r.role] || r.role}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}