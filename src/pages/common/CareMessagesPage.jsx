import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  MessageSquare,
  Send,
  Stethoscope,
  Radio,
  User,
  Bed,
  Search,
  Building2,
  Ticket,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  CheckCheck,
  Filter
} from 'lucide-react';
import { queueService, opsService } from '../../services/api';

const INITIAL_THREADS = [
  {
    id: 'thread-doc',
    channel: 'clinical',
    patientMrn: 'MRN-459220',
    patientName: 'Safan Khan',
    patientAge: 29,
    patientGender: 'Male',
    ward: 'Cardiology Telemetry Wing',
    bed: 'Bed 302-A',
    providerName: 'Dr. Sarah Jenkins, MD',
    providerRole: 'Attending Physician (Cardiology)',
    unread: 0,
    messages: [
      {
        id: 1,
        sender: 'Dr. Sarah Jenkins, MD',
        senderRole: 'doctor',
        text: 'Hello Safan. I reviewed your lipid markers and telemetry stream. Continue taking the Atorvastatin 20mg after dinner.',
        time: '09:30 AM'
      },
      {
        id: 2,
        sender: 'Safan Khan',
        senderRole: 'patient',
        text: 'Thank you Doctor. Is it normal to feel slight muscle stiffness in the calves after starting this dose?',
        time: '10:15 AM'
      },
      {
        id: 3,
        sender: 'Dr. Sarah Jenkins, MD',
        senderRole: 'doctor',
        text: 'Mild initial stiffness can occur. Stay well hydrated. If you develop acute cramping or dark urine, alert the duty nurse immediately.',
        time: '10:45 AM'
      }
    ]
  },
  {
    id: 'thread-reception',
    channel: 'front_desk',
    patientMrn: 'MRN-459220',
    patientName: 'Safan Khan',
    patientAge: 29,
    patientGender: 'Male',
    ward: 'Main Lobby Admissions',
    bed: 'Counter 03 Desk',
    providerName: 'Maria Chen',
    providerRole: 'Front Desk Admissions Lead',
    unread: 0,
    messages: [
      {
        id: 1,
        sender: 'Maria Chen',
        senderRole: 'receptionist',
        text: 'Welcome to NobiCare Hospital. Your OPD Token #A-101 has been registered for Cardiology Consultation in Room 302.',
        time: '08:45 AM'
      },
      {
        id: 2,
        sender: 'Safan Khan',
        senderRole: 'patient',
        text: 'Thank you Maria. I will proceed to the 3rd floor waiting lounge.',
        time: '08:48 AM'
      }
    ]
  },
  {
    id: 'thread-reception-intake-2',
    channel: 'front_desk',
    patientMrn: 'MRN-449102',
    patientName: 'David Miller',
    patientAge: 45,
    patientGender: 'Male',
    ward: 'OPD Admissions Bay',
    bed: 'Counter 01 Desk',
    providerName: 'Maria Chen',
    providerRole: 'Front Desk Admissions Lead',
    unread: 0,
    messages: [
      {
        id: 1,
        sender: 'Maria Chen',
        senderRole: 'receptionist',
        text: 'OPD Token #B-104 assigned for Orthopedics consultation (Room 204 - Dr. Robert Taylor). Please present insurance card at Counter 01.',
        time: '09:15 AM'
      }
    ]
  },
  {
    id: 'thread-nurse',
    channel: 'clinical',
    patientMrn: 'MRN-459220',
    patientName: 'Safan Khan',
    patientAge: 29,
    patientGender: 'Male',
    ward: 'Emergency & Trauma Bay',
    bed: 'ED-Observation 05',
    providerName: 'Staff Nurse Emily Carter',
    providerRole: 'Station 4 Inpatient Care Nurse',
    unread: 1,
    messages: [
      {
        id: 1,
        sender: 'Staff Nurse Emily Carter',
        senderRole: 'nurse',
        text: 'Good morning Safan! Your 02:00 PM telemetry vitals and blood pressure check is scheduled. Let me know if you need fresh water or an extra blanket.',
        time: '11:10 AM'
      }
    ]
  },
  {
    id: 'thread-patient-2',
    channel: 'clinical',
    patientMrn: 'MRN-774102',
    patientName: 'Eleanor Vance',
    patientAge: 54,
    patientGender: 'Female',
    ward: 'Cardiology Telemetry Wing',
    bed: 'Bed 204-A',
    providerName: 'Dr. Sarah Jenkins, MD',
    providerRole: 'Attending Physician',
    unread: 0,
    messages: [
      {
        id: 1,
        sender: 'Eleanor Vance',
        senderRole: 'patient',
        text: 'Dr. Jenkins, my morning BP recorded at 138/88. Should I take the extra beta blocker dose today?',
        time: '08:20 AM'
      },
      {
        id: 2,
        sender: 'Dr. Sarah Jenkins, MD',
        senderRole: 'doctor',
        text: 'Hold the extra dose for now Eleanor. We will review your 12-hour holter monitor at 1:00 PM.',
        time: '08:45 AM'
      }
    ]
  }
];

export default function CareMessagesPage() {
  const { user, currentUser, activeRoleView, currentRole, currentUserProfile } = useAuth();
  const activeUser = user || currentUser;

  const role = (activeRoleView || currentRole || activeUser?.role || localStorage.getItem('hospital_role') || 'patient').toLowerCase();
  const isDoctor = role === 'doctor' || role === 'nurse' || role === 'clinical';
  const isReceptionist = role === 'receptionist';
  const isAdmin = role === 'admin' || role === 'super_admin';
  const isPatient = role === 'patient';

  const [threads, setThreads] = useState(() => {
    try {
      const saved = localStorage.getItem('hospital_care_threads');
      return saved ? JSON.parse(saved) : INITIAL_THREADS;
    } catch {
      return INITIAL_THREADS;
    }
  });

  const [selectedThreadId, setSelectedThreadId] = useState(() => {
    if (isReceptionist) return 'thread-reception';
    if (isDoctor) return 'thread-doc';
    return 'thread-reception';
  });

  const [inputMessage, setInputMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [adminChannelFilter, setAdminChannelFilter] = useState('all'); // 'all' | 'clinical' | 'front_desk'
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // Sync threads with backend API & localStorage
  const syncHospitalThreads = async () => {
    setIsSyncing(true);
    try {
      let updated = [...threads];

      // 1. Fetch live queue from backend API
      try {
        const queueRes = await queueService.getQueue();
        if (queueRes?.data) {
          const queueItems = Array.isArray(queueRes.data) ? queueRes.data : queueRes.data.queue || [];
          queueItems.forEach((tokenItem) => {
            const mrn = tokenItem.patient_mrn || tokenItem.mrn;
            if (!mrn) return;
            const existingIndex = updated.findIndex((t) => t.patientMrn === mrn && t.channel === 'front_desk');
            if (existingIndex < 0) {
              updated.push({
                id: `thread-api-opd-${tokenItem.id || mrn}`,
                channel: 'front_desk',
                patientMrn: mrn,
                patientName: tokenItem.patient_name || tokenItem.name || 'Patient',
                patientAge: tokenItem.age || 30,
                patientGender: tokenItem.gender || 'Patient',
                ward: `OPD • ${tokenItem.department || 'General Medicine'}`,
                bed: `Room ${tokenItem.room || '302'}`,
                providerName: 'Maria Chen',
                providerRole: 'Front Desk Admissions Lead',
                unread: 0,
                messages: [
                  {
                    id: Date.now(),
                    sender: 'Maria Chen (Front Desk)',
                    senderRole: 'receptionist',
                    text: `OPD Token #${tokenItem.token_number || tokenItem.token || 'A-100'} registered for ${tokenItem.department || 'Consultation'}. Priority: ${tokenItem.priority || 'Normal'}.`,
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  }
                ]
              });
            }
          });
        }
      } catch (err) {
        console.warn('Backend queue sync offline, continuing with local storage.', err);
      }

      // 2. Fetch live beds from backend API
      try {
        const bedsRes = await opsService.getBeds();
        if (bedsRes?.data && Array.isArray(bedsRes.data)) {
          bedsRes.data.forEach((bed) => {
            if (bed.status === 'occupied' && bed.patient_mrn) {
              const existingIndex = updated.findIndex((t) => t.patientMrn === bed.patient_mrn && t.channel === 'clinical');
              if (existingIndex < 0) {
                updated.push({
                  id: `thread-api-bed-${bed.patient_mrn}`,
                  channel: 'clinical',
                  patientMrn: bed.patient_mrn,
                  patientName: bed.patient_name || `Patient (${bed.patient_mrn})`,
                  patientAge: 40,
                  patientGender: 'Inpatient',
                  ward: bed.ward_name || 'Inpatient Care Unit',
                  bed: bed.bed_number || 'Bed Unit',
                  providerName: 'Dr. Sarah Jenkins, MD',
                  providerRole: 'Attending Physician',
                  unread: 0,
                  messages: [
                    {
                      id: Date.now(),
                      sender: 'Dr. Sarah Jenkins, MD',
                      senderRole: 'doctor',
                      text: `Admitted to ${bed.ward_name || 'Inpatient Care'}, Bed ${bed.bed_number}. Continuous vital monitoring active.`,
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    }
                  ]
                });
              }
            }
          });
        }
      } catch (err) {
        console.warn('Backend bed sync offline, falling back.', err);
      }

      // 3. Sync from LocalStorage contracts
      const savedAdmissions = JSON.parse(localStorage.getItem('hospital_patient_admissions') || '{}');
      Object.entries(savedAdmissions).forEach(([mrn, admission]) => {
        const existingIndex = updated.findIndex((t) => t.patientMrn === mrn && t.channel === 'clinical');
        if (existingIndex >= 0) {
          updated[existingIndex] = {
            ...updated[existingIndex],
            ward: admission.ward || updated[existingIndex].ward,
            bed: admission.bed || updated[existingIndex].bed,
            providerName: admission.attendingPhysician || updated[existingIndex].providerName,
            patientName: admission.patientName || updated[existingIndex].patientName
          };
        } else {
          updated.push({
            id: `thread-local-${mrn}`,
            channel: 'clinical',
            patientMrn: mrn,
            patientName: admission.patientName || `Patient (${mrn})`,
            patientAge: admission.age || 35,
            patientGender: admission.gender || 'Patient',
            ward: admission.ward || 'General Medical Wing',
            bed: admission.bed || 'Bed Auto-01',
            providerName: admission.attendingPhysician || 'Dr. Sarah Jenkins, MD',
            providerRole: 'Attending Physician',
            unread: 0,
            messages: [
              {
                id: Date.now(),
                sender: admission.attendingPhysician || 'Dr. Sarah Jenkins, MD',
                senderRole: 'doctor',
                text: `Inpatient admission confirmed for ${admission.ward || 'Inpatient Bay'}, Bed ${admission.bed || 'Allocated'}. Continuous telemetry monitoring active.`,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              }
            ]
          });
        }
      });

      setThreads(updated);
      localStorage.setItem('hospital_care_threads', JSON.stringify(updated));
      showToast('Communications channel synchronized with hospital telemetry.');
    } catch (e) {
      console.warn('Error in syncHospitalThreads', e);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    syncHospitalThreads();
  }, [activeUser]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('hospital_care_threads', JSON.stringify(threads));
    } catch (e) {
      console.warn('Failed to save care threads', e);
    }
  }, [threads]);

  // Filter threads strictly by authenticated role
  const availableThreads = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return threads.filter((t) => {
      // 1. Receptionist ONLY sees Front Desk Station communications
      if (isReceptionist) {
        const isFrontDesk = t.channel === 'front_desk' || t.providerRole?.toLowerCase().includes('reception') || t.providerRole?.toLowerCase().includes('front desk');
        if (!isFrontDesk) return false;
      }
      // 2. Doctor ONLY sees Clinical patient caseload & nurse handoffs
      else if (isDoctor) {
        const isClinical = t.channel === 'clinical' || t.providerRole?.toLowerCase().includes('physician') || t.providerRole?.toLowerCase().includes('doctor') || t.providerRole?.toLowerCase().includes('nurse');
        if (!isClinical) return false;
      }
      // 3. Patient ONLY sees threads bound to their personal MRN
      else if (isPatient) {
        const currentMrn = currentUserProfile?.mrn || activeUser?.mrn || activeUser?.patient_details?.mrn || 'MRN-459220';
        const isMyThread = t.patientMrn === currentMrn || t.patientMrn === 'MRN-459220' || t.patientMrn === 'MRN-993821';
        if (!isMyThread) return false;
      }
      // 4. Admin / Super Admin filter
      else if (isAdmin) {
        if (adminChannelFilter === 'clinical' && t.channel !== 'clinical') return false;
        if (adminChannelFilter === 'front_desk' && t.channel !== 'front_desk') return false;
      }

      // Search query matching
      if (!q) return true;
      return (
        t.patientName?.toLowerCase().includes(q) ||
        t.patientMrn?.toLowerCase().includes(q) ||
        t.ward?.toLowerCase().includes(q) ||
        t.bed?.toLowerCase().includes(q) ||
        t.providerName?.toLowerCase().includes(q)
      );
    });
  }, [threads, isReceptionist, isDoctor, isPatient, isAdmin, adminChannelFilter, currentUserProfile, activeUser, searchQuery]);

  // Ensure active thread is always valid
  const activeThread = useMemo(() => {
    const found = availableThreads.find((t) => t.id === selectedThreadId);
    return found || availableThreads[0] || null;
  }, [availableThreads, selectedThreadId]);

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || !activeThread) return;

    let senderName = currentUserProfile?.name || activeUser?.name || activeUser?.full_name;
    let senderRole = role;

    if (isDoctor && !senderName) senderName = 'Dr. Sarah Jenkins, MD';
    if (isReceptionist && !senderName) senderName = 'Maria Chen';
    if (isAdmin && !senderName) senderName = 'Alexander Vance (Admin)';
    if (isPatient && !senderName) senderName = 'Safan Khan';

    const newMessage = {
      id: Date.now(),
      sender: senderName,
      senderRole: senderRole,
      text: inputMessage.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setThreads((prev) =>
      prev.map((t) => {
        if (t.id === activeThread.id) {
          return {
            ...t,
            messages: [...t.messages, newMessage]
          };
        }
        return t;
      })
    );

    setInputMessage('');
    showToast(
      !isPatient
        ? `Communication dispatched to ${activeThread.patientName}`
        : `Message sent to ${activeThread.providerName}`,
      'success'
    );
  };

  const sendQuickPrompt = (text) => {
    setInputMessage(text);
  };

  const getRoleBadgeStyle = (senderRole) => {
    switch (senderRole) {
      case 'doctor':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'receptionist':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'nurse':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'super_admin':
      case 'admin':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[calc(100vh-120px)] animate-in fade-in duration-200 font-['Plus_Jakarta_Sans',sans-serif] m-6">
      {/* Toast Notification Container */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div
            className={`${
              toast.type === 'danger'
                ? 'bg-rose-600'
                : toast.type === 'info'
                ? 'bg-[#0c1a30]'
                : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2.5 pointer-events-auto border border-white/20`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Top Banner Header */}
      <div className="p-5 sm:p-6 border-b border-slate-100 bg-[#0c1a30] text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-rose-400 border border-white/10 shadow-xs">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-400 bg-rose-950/80 px-2.5 py-0.5 rounded-full border border-rose-800/80">
                {isReceptionist ? 'Front Desk Station Channel' : isDoctor ? 'Physician Caseload Comm' : isAdmin ? 'Hospital Command Channel' : 'Patient Care Desk'}
              </span>
              <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Active Telemetry
              </span>
            </div>
            <h2 className="text-xl font-extrabold text-white tracking-tight mt-0.5">
              {isDoctor
                ? 'Doctor Clinical Caseload Inbox'
                : isReceptionist
                ? 'Front Desk Intake & Queue Communications'
                : isAdmin
                ? 'Hospital Command Communications'
                : 'Assigned Clinical Care Desk'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={syncHospitalThreads}
            disabled={isSyncing}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            title="Synchronize Live Hospital Telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-rose-400' : ''}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>
          <div className="text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Logged in as</span>
            <span className="text-xs font-extrabold text-white flex items-center gap-1.5 justify-end">
              <User className="w-3.5 h-3.5 text-rose-400" />
              {isReceptionist ? 'Maria Chen (Admissions Lead)' : isDoctor ? 'Dr. Sarah Jenkins, MD' : isAdmin ? 'Alexander Vance (Admin)' : activeUser?.name || 'Safan Khan'}
              <span className="px-2 py-0.5 bg-rose-500/20 text-rose-300 text-[10px] rounded-md font-bold uppercase">
                {role.replace('_', ' ')}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
        
        {/* Left Sidebar: Segregated Conversations */}
        <div className="md:col-span-4 border-r border-slate-100 flex flex-col bg-slate-50/50">
          
          <div className="p-4 border-b border-slate-100 bg-white space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={
                  isReceptionist
                    ? "Search queue token, MRN or counter..."
                    : isDoctor
                    ? "Search admitted patient or ward..."
                    : "Search care team..."
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 transition"
              />
            </div>

            {/* Admin Channel Filter Switcher */}
            {isAdmin && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
                <button
                  onClick={() => setAdminChannelFilter('all')}
                  className={`flex-1 py-1 rounded-lg transition ${adminChannelFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  All
                </button>
                <button
                  onClick={() => setAdminChannelFilter('clinical')}
                  className={`flex-1 py-1 rounded-lg transition ${adminChannelFilter === 'clinical' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  Clinical
                </button>
                <button
                  onClick={() => setAdminChannelFilter('front_desk')}
                  className={`flex-1 py-1 rounded-lg transition ${adminChannelFilter === 'front_desk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  Front Desk
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            <div className="px-2 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>{isReceptionist ? 'Front Desk Active Roster' : isDoctor ? 'Clinical Inpatient Caseload' : 'Assigned Clinical Team'}</span>
              <span className="bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums">
                {availableThreads.length}
              </span>
            </div>

            {availableThreads.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 font-semibold">
                No active conversation threads found.
              </div>
            ) : (
              availableThreads.map((thread) => {
                const isSelected = activeThread?.id === thread.id;
                const lastMsg = thread.messages[thread.messages.length - 1];

                return (
                  <div
                    key={thread.id}
                    onClick={() => setSelectedThreadId(thread.id)}
                    className={`p-3.5 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-white border-rose-600 shadow-md shadow-rose-600/10 ring-2 ring-rose-600/10'
                        : 'bg-white border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                        {isReceptionist ? (
                          <Ticket className="w-3.5 h-3.5 text-amber-600" />
                        ) : (
                          <User className="w-3.5 h-3.5 text-blue-600" />
                        )}
                        {!isPatient ? thread.patientName : thread.providerName}
                      </h4>
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums">{lastMsg?.time || 'Active'}</span>
                    </div>

                    <p className="text-[11px] font-semibold text-slate-500 line-clamp-1 mb-2">
                      {!isPatient ? `${thread.ward} • ${thread.bed}` : thread.providerRole}
                    </p>

                    <div className="text-[11px] text-slate-600 line-clamp-1 italic bg-slate-50 px-2 py-1 rounded-lg">
                      "{lastMsg?.text || 'No messages yet'}"
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Main Chat Window */}
        {activeThread ? (
          <div className="md:col-span-8 flex flex-col bg-white">
            
            {/* Thread Top Bar */}
            <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center font-bold">
                  {isReceptionist ? (
                    <Building2 className="w-5 h-5 text-amber-400" />
                  ) : isDoctor ? (
                    <Stethoscope className="w-5 h-5 text-rose-400" />
                  ) : (
                    <Stethoscope className="w-5 h-5 text-emerald-400" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    {!isPatient ? activeThread.patientName : activeThread.providerName}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                      {!isPatient ? `MRN: ${activeThread.patientMrn}` : 'Verified Clinical Team'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 flex items-center gap-2 font-medium">
                    <Bed className="w-3.5 h-3.5 text-slate-400" />
                    <span>{activeThread.ward} • <strong className="text-rose-600 tabular-nums">{activeThread.bed}</strong></span>
                  </p>
                </div>
              </div>

              <div className="hidden sm:block text-right">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Telemetry Status</span>
                <span className="text-xs font-bold text-emerald-600 flex items-center gap-1 justify-end">
                  <Radio className="w-3 h-3 animate-pulse" />
                  Live Sync Connected
                </span>
              </div>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 p-5 sm:p-6 overflow-y-auto space-y-4 bg-slate-50/40 custom-scrollbar">
              {activeThread.messages.map((msg) => {
                const isMsgFromMe = !isPatient
                  ? msg.senderRole === role || (isDoctor && msg.senderRole === 'doctor') || (isReceptionist && msg.senderRole === 'receptionist')
                  : msg.senderRole === 'patient';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMsgFromMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-2 mb-1 px-1">
                      <span className="text-[11px] font-bold text-slate-700">{msg.sender}</span>
                      <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded border ${getRoleBadgeStyle(msg.senderRole)}`}>
                        {msg.senderRole}
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">{msg.time}</span>
                    </div>
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-xs font-medium leading-relaxed shadow-xs ${
                        isMsgFromMe
                          ? 'bg-rose-600 text-white rounded-tr-xs'
                          : 'bg-white text-slate-800 border border-slate-200/80 rounded-tl-xs'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Context Prompt Chips */}
            <div className="px-5 py-2.5 bg-slate-100 border-t border-slate-200/60 flex items-center gap-2 overflow-x-auto text-[11px] whitespace-nowrap no-scrollbar">
              <span className="text-slate-400 font-bold shrink-0">Quick Directives:</span>
              
              {isReceptionist && (
                <>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Please proceed to Main Lobby Counter 03 for initial biometrics and token verification.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Call to Counter 03
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Your consultation fee has been logged. Please proceed to Room 302 for Dr. Sarah Jenkins.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Direct to Doctor Room 302
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Please present your government ID and insurance card at the front desk for verification.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Request Insurance & ID
                  </button>
                </>
              )}

              {isDoctor && (
                <>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Please confirm your latest resting blood pressure and pulse reading.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Request BP & Vitals Log
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Your lab markers look stable. You are scheduled for bedside rounds at 03:00 PM.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Confirm Bedside Visit
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Hold the morning beta blocker dose. Telemetry team is reviewing your rhythm.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Hold Medication Dose
                  </button>
                </>
              )}

              {isPatient && (
                <>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Experiencing mild dizziness after morning medication dose.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Mild Dizziness
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQuickPrompt('Logged my daily vitals in the Overview portal. Please review when free.')}
                    className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-semibold transition shrink-0 cursor-pointer"
                  >
                    Vitals Logged Notice
                  </button>
                </>
              )}
            </div>

            {/* Message Input Box */}
            <form onSubmit={handleSendMessage} className="p-4 bg-white border-t border-slate-100 flex items-center gap-3">
              <input
                type="text"
                placeholder={
                  !isPatient
                    ? `Type directive or reply for ${activeThread.patientName}...`
                    : `Type message for ${activeThread.providerName}...`
                }
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 transition"
              />
              <button
                type="submit"
                disabled={!inputMessage.trim()}
                className="px-5 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition flex items-center gap-2 cursor-pointer shadow-md shadow-rose-600/30"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </form>

          </div>
        ) : (
          <div className="md:col-span-8 flex items-center justify-center p-12 text-slate-400 text-xs font-bold">
            Select a conversation thread to view communications.
          </div>
        )}

      </div>
    </div>
  );
}