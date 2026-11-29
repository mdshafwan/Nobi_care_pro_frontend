import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Ticket,
  Clock,
  Building2,
  Users,
  RefreshCw,
  Stethoscope,
  Activity,
  Send,
  CheckCircle2,
  Thermometer,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { queueService, authService } from '../../services/api';


const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const POLL_MS = 5000;
const NO_PREFERENCE_LABEL = 'No Preference (Receptionist Assigns Available Doctor)';

const QUICK_SYMPTOMS = [
  'Fever & Chills',
  'Severe Headache',
  'Cough & Cold',
  'Chest Discomfort',
  'Stomach Pain & Nausea',
  'High Blood Pressure Refill',
  'Body Ache & Fatigue',
  'Routine Health Checkup',
];

const CLOSED_TOKEN_STATUSES = ['COMPLETED', 'CANCELLED'];


function readStoredToken() {
  return localStorage.getItem('nobicare_token') || localStorage.getItem('hospital_access_token') || '';
}

function normalizeMrn(value) {
  return String(value || '').trim().toUpperCase();
}

function normalizeStatus(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '_');
}

function pick(obj, ...keys) {
  if (!obj) return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return null;
}

function purgeLegacyKeys() {
  ['hospital_opd_queue', 'hospital_token_requests', 'user'].forEach((key) =>
    localStorage.removeItem(key)
  );
}

// Patient's own booking requests. The server filters by the logged-in patient.
async function fetchMyRequests() {
  const res = await fetch(`${API_BASE}/api/queue/requests/mine`, {
    headers: { Authorization: `Bearer ${readStoredToken()}` },
  });
  if (!res.ok) {
    throw new Error(`Request list failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}


export default function PatientTokenPage() {
  const [currentUser, setCurrentUser] = useState(null);
  // 'loading' | 'ready' | 'signed_out' | 'error'
  const [sessionState, setSessionState] = useState('loading');
  const [activeQueueRows, setActiveQueueRows] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);

  const [symptomsDescription, setSymptomsDescription] = useState('');
  const [urgencySelection, setUrgencySelection] = useState('Normal');
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [submitError, setSubmitError] = useState('');


  // 1. Identity comes only from the backend. No stored-user fallback.
  const loadSession = useCallback(async () => {
    try {
      const user = await authService.getCurrentUser();
      if (user && user.id) {
        setCurrentUser(user);
        setSessionState('ready');
        localStorage.setItem('nobicare_user', JSON.stringify(user));
        localStorage.setItem('hospital_active_user', JSON.stringify(user));
        return user;
      }
      setCurrentUser(null);
      setSessionState('signed_out');
      return null;
    } catch (err) {
      setCurrentUser(null);
      const status = err?.response?.status;
      setSessionState(status === 401 || status === 403 ? 'signed_out' : 'error');
      return null;
    }
  }, []);


  // 2. Live data. If one call fails, keep the last good data for that part.
  const loadLiveData = useCallback(async () => {
    const [queueRes, requestsRes] = await Promise.allSettled([
      queueService.getActiveQueue(),
      fetchMyRequests(),
    ]);

    let healthy = false;

    if (queueRes.status === 'fulfilled') {
      setActiveQueueRows(Array.isArray(queueRes.value) ? queueRes.value : []);
      healthy = true;
    }

    if (requestsRes.status === 'fulfilled') {
      setMyRequests(requestsRes.value);
      healthy = true;
    }

    setBackendOnline(healthy);
  }, []);


  // Load the session once, then the live data if the user is a patient.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      purgeLegacyKeys();
      const user = await loadSession();
      if (!cancelled && user && user.role === 'patient') {
        await loadLiveData();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSession, loadLiveData]);


  const isPatient = sessionState === 'ready' && currentUser?.role === 'patient';

  // Poll only while a patient is signed in.
  useEffect(() => {
    if (!isPatient) return undefined;
    const id = setInterval(() => {
      loadLiveData();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [isPatient, loadLiveData]);


  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadLiveData();
    setTimeout(() => setIsRefreshing(false), 450);
  };


  const activeMrn = useMemo(() => {
    return normalizeMrn(
      pick(currentUser, 'mrn', 'patientMrn', 'staffOrMrnId', 'staff_or_mrn_id')
    );
  }, [currentUser]);

  const activeFullName = useMemo(() => {
    return pick(currentUser, 'fullName', 'full_name', 'username') || 'Patient';
  }, [currentUser]);


  // Match by MRN only. Name matching could show another patient's data.
  const myActiveToken = useMemo(() => {
    if (!activeMrn) return null;
    return (
      activeQueueRows.find(
        (row) =>
          normalizeMrn(row.mrn) === activeMrn &&
          !CLOSED_TOKEN_STATUSES.includes(normalizeStatus(row.status))
      ) || null
    );
  }, [activeQueueRows, activeMrn]);

  const myPendingRequest = useMemo(() => {
    if (!activeMrn) return null;
    return (
      myRequests.find(
        (req) => normalizeMrn(req.mrn) === activeMrn && normalizeStatus(req.status) === 'PENDING'
      ) || null
    );
  }, [myRequests, activeMrn]);

  const isServing = myActiveToken
    ? normalizeStatus(myActiveToken.status) === 'IN_CONSULTATION'
    : false;


  const handleSendRequestToReception = async (e) => {
    e.preventDefault();
    const text = symptomsDescription.trim();
    if (!text || !activeMrn) return;

    setIsSubmittingRequest(true);
    setSubmitError('');

    try {
      // Identity is taken from the login on the server, so only request details are sent.
      await queueService.createRequest({
        symptoms: text,
        rawSymptoms: [text],
        preferredDoctor: NO_PREFERENCE_LABEL,
        urgency: urgencySelection.toUpperCase(),
      });
      setSymptomsDescription('');
      await loadLiveData();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setSubmitError(
        typeof detail === 'string' ? detail : 'Could not submit your request. Please try again.'
      );
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleChipClick = (symptom) => {
    if (symptomsDescription.includes(symptom)) return;
    setSymptomsDescription((prev) => (prev ? `${prev}, ${symptom}` : symptom));
  };


  // ---- Screens for non-patient or unavailable sessions ----
  const messageCard = (title, body) => (
    <div className="min-h-screen bg-[#FAFAF8] p-8 font-['Plus_Jakarta_Sans',sans-serif]">
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200/90 p-8 text-center space-y-3">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500">{body}</p>
      </div>
    </div>
  );

  if (sessionState === 'loading') {
    return messageCard('Loading your token...', 'Checking your session.');
  }
  if (sessionState === 'signed_out') {
    return messageCard('Please sign in', 'Your session has expired. Sign in as a patient to view your token.');
  }
  if (sessionState === 'error') {
    return messageCard('Cannot reach the server', 'Check that the backend is running, then refresh this page.');
  }
  if (currentUser?.role !== 'patient') {
    return messageCard('Patient portal only', 'Sign in as a patient to view your token.');
  }


  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-800 antialiased p-6 lg:p-8 space-y-8 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700 mb-1">
            <Ticket className="w-4 h-4 text-teal-600" />
            <span>Outpatient Department • Live Queue & Booking</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Consultation Token Command
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Patient Portal:{' '}
            <span className="font-semibold text-slate-800 capitalize">{activeFullName}</span>{' '}
            • <span className="tabular-nums font-mono">{activeMrn || 'MRN not found'}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleManualRefresh}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 transition-all ${
              isRefreshing ? 'opacity-70' : ''
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync Live Queue</span>
          </button>

          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${
              backendOnline
                ? 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
                : 'bg-rose-50 border-rose-200/80 text-rose-800'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
              }`}
            />
            <span>{backendOnline ? 'Live API Connected' : 'Backend Disconnected'}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left column: token, pending review, or booking form */}
        <div className="lg:col-span-7 space-y-6">
          {myActiveToken ? (
            /* STATE 1: patient has an active token */
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
              <div className="bg-gradient-to-r from-teal-700 via-teal-800 to-slate-900 px-6 py-5 text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20">
                    <Ticket className="w-5 h-5 text-teal-200" />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-teal-200 uppercase tracking-widest block">
                      Active OPD Token
                    </span>
                    <h2 className="text-xl font-bold tracking-tight">Today's Appointment</h2>
                  </div>
                </div>

                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                    isServing
                      ? 'bg-amber-400 text-amber-950 animate-pulse'
                      : 'bg-teal-500/30 text-teal-100 border border-teal-400/30'
                  }`}
                >
                  {isServing ? 'In Consultation' : 'In Waiting Queue'}
                </span>
              </div>

              <div className="p-6 sm:p-8 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                  <div>
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block mb-1">
                      Your Token Number
                    </span>
                    <div className="text-4xl sm:text-5xl font-extrabold text-teal-900 tracking-tight tabular-nums">
                      {pick(myActiveToken, 'tokenNumber', 'token_number') || '—'}
                    </div>
                    <span className="text-xs text-slate-500 mt-1 block">
                      Issued for{' '}
                      <span className="font-semibold text-slate-700 capitalize">
                        {pick(myActiveToken, 'patientName', 'patient_name') || activeFullName}
                      </span>{' '}
                      • Front Desk Reception
                    </span>
                  </div>

                  <div className="bg-teal-50/70 border border-teal-100/90 rounded-2xl p-4 sm:text-right min-w-[200px]">
                    <span className="text-xs font-semibold text-teal-800 uppercase tracking-wider block mb-1">
                      Estimated Window
                    </span>
                    <div className="text-2xl font-bold text-teal-950">
                      {pick(myActiveToken, 'estimatedTime', 'estimated_time') || 'To be confirmed'}
                    </div>
                    <span className="text-xs text-teal-700/80 mt-0.5 flex items-center sm:justify-end gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {isServing ? 'With attending doctor now' : 'Please wait for your number'}
                    </span>
                  </div>
                </div>

                {/* Position card: no line count, since other patients' tokens are not sent to this page */}
                <div
                  className={`p-5 rounded-2xl border ${
                    isServing
                      ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isServing ? 'bg-amber-500 text-white' : 'bg-teal-700 text-white'
                      }`}
                    >
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-semibold">
                        {isServing
                          ? 'Your token is being attended now'
                          : 'Your token is in the waiting queue'}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {isServing
                          ? `Please proceed directly to ${pick(myActiveToken, 'chamber', 'room') || 'your assigned room'}.`
                          : 'Please remain seated in the OPD waiting lounge. The duty nurse will announce your token.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Doctor and chamber: real values only, no fallbacks */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                    <div className="flex items-center gap-2.5 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                        <Stethoscope className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                          Attending Physician
                        </span>
                        <h4 className="text-sm font-bold text-slate-800">
                          {pick(myActiveToken, 'doctorName', 'doctor_name') || 'To be assigned'}
                        </h4>
                      </div>
                    </div>
                    {pick(myActiveToken, 'department') && (
                      <span className="inline-block text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md mt-1">
                        {myActiveToken.department}
                      </span>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                    <div className="flex items-center gap-2.5 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                          Chamber Location
                        </span>
                        <h4 className="text-sm font-bold text-slate-800">
                          {pick(myActiveToken, 'chamber', 'room') || 'To be assigned'}
                        </h4>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : myPendingRequest ? (
            /* STATE 2: request sent, receptionist has not approved it yet */
            <div className="bg-white rounded-3xl border border-amber-200/90 p-8 shadow-xs space-y-6 text-center">
              <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-700 mx-auto flex items-center justify-center border border-amber-200 animate-pulse">
                <Clock className="w-8 h-8" />
              </div>

              <div className="max-w-md mx-auto space-y-2">
                <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 uppercase tracking-wider">
                  Request Pending Receptionist Review
                </span>
                <h3 className="text-xl font-bold text-slate-900 pt-2">
                  We've Received Your Health Request!
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Your request has reached the front desk. The receptionist will assign a doctor and your consultation room.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/60 text-xs text-amber-900 max-w-md mx-auto text-left space-y-2">
                <div className="flex justify-between gap-4">
                  <span className="text-amber-700 font-medium">Symptoms / Complaint:</span>
                  <span className="font-bold text-right">{myPendingRequest.symptoms || '—'}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-amber-700 font-medium">Doctor Preference:</span>
                  <span className="font-bold text-right">
                    {pick(myPendingRequest, 'preferredDoctor', 'preferred_doctor') || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-amber-700 font-medium">Requested At:</span>
                  <span className="font-bold tabular-nums">
                    {pick(myPendingRequest, 'requestedAt', 'requested_at') || '—'}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200/70 text-xs text-teal-900 max-w-md mx-auto flex items-center gap-2 text-left">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Once the receptionist assigns your doctor, this screen will change to your live token.</span>
              </div>
            </div>
          ) : (
            /* STATE 3: no token and no pending request, so show the booking form */
            <div className="bg-white rounded-3xl border border-slate-200/90 p-7 sm:p-8 shadow-xs space-y-6">
              <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
                  <Thermometer className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Need to See a Doctor? Request a Consultation
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tell us what you're feeling (e.g. fever, headache). Reception will assign an available physician.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-700 block">
                  Quick Select Common Symptoms (Tap to add):
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_SYMPTOMS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => handleChipClick(sym)}
                      className="px-3 py-1.5 rounded-xl text-xs bg-slate-100 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200 text-slate-700 transition-colors"
                    >
                      + {sym}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSendRequestToReception} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Describe How You Feel / Chief Complaint <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={symptomsDescription}
                    onChange={(e) => setSymptomsDescription(e.target.value)}
                    placeholder="e.g. Routine follow-up, mild chest tightness, lipid marker review..."
                    className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Doctor Preference
                    </label>
                    <div className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-slate-50 text-slate-600">
                      No Preference — Receptionist Assigns Available Doctor
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Urgency
                    </label>
                    <select
                      value={urgencySelection}
                      onChange={(e) => setUrgencySelection(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white outline-none cursor-pointer"
                    >
                      <option value="Normal">Normal Consultation</option>
                      <option value="Priority">Priority (High discomfort)</option>
                      <option value="Urgent">Urgent / Severe</option>
                    </select>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>The receptionist will review your symptoms, verify doctor availability, assign your chamber room, and activate your token.</span>
                </div>

                {submitError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {submitError}
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmittingRequest}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors shadow-xs shadow-rose-600/20 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSubmittingRequest ? 'Sending Request...' : 'Send Request to Receptionist'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Right column: this patient's own status only */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  My Queue Status
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-medium">Private view</span>
            </div>

            {myActiveToken ? (
              <div
                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                  isServing ? 'bg-amber-50/50 border-amber-200' : 'bg-teal-50/80 border-teal-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs tabular-nums ${
                      isServing ? 'bg-amber-500 text-white' : 'bg-teal-700 text-white'
                    }`}
                  >
                    {String(pick(myActiveToken, 'tokenNumber', 'token_number') || '—').slice(-3)}
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">
                      {pick(myActiveToken, 'tokenNumber', 'token_number') || '—'}
                    </span>
                    <span className="text-[11px] text-slate-500 block">
                      Est: {pick(myActiveToken, 'estimatedTime', 'estimated_time') || 'To be confirmed'}
                    </span>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                    isServing ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {isServing ? 'Inside' : (<><Clock className="w-3 h-3 text-slate-400" />Waiting</>)}
                </span>
              </div>
            ) : myPendingRequest ? (
              <div className="py-6 text-center text-xs text-amber-800">
                Your request is waiting for receptionist review.
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                You have no active token right now.
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              For privacy, only your own token is shown on this page.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}