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
  AlertCircle,
  Thermometer,
  HeartPulse,
  Sparkles,
  HelpCircle,
  UserCheck
} from 'lucide-react';
import { queueService, authService } from '../../services/api';

// Quick symptom chips for easy patient selection
const QUICK_SYMPTOMS = [
  'Fever & Chills',
  'Severe Headache',
  'Cough & Cold',
  'Chest Discomfort',
  'Stomach Pain & Nausea',
  'High Blood Pressure Refill',
  'Body Ache & Fatigue',
  'Routine Health Checkup'
];

export default function PatientTokenPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [opdQueue, setOpdQueue] = useState([]);
  const [tokenRequests, setTokenRequests] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);

  // Patient Request Form State
  const [symptomsDescription, setSymptomsDescription] = useState('');
  const [selectedDoctorPreference, setSelectedDoctorPreference] = useState('ANY');
  const [urgencySelection, setUrgencySelection] = useState('Normal');
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [requestSentNotice, setRequestSentNotice] = useState(false);

  // 1. Purge legacy mock data & hydrate verified user from PostgreSQL
  const syncUserSession = useCallback(async () => {
    try {
      // Purge known legacy mock localStorage keys that cause ghost data
      localStorage.removeItem('hospital_opd_queue');
      localStorage.removeItem('hospital_token_requests');
      localStorage.removeItem('user'); // old mock user key

      // Priority 1: Fetch fresh verified user directly from backend API
      const liveUser = await authService.getCurrentUser();
      if (liveUser && liveUser.id) {
        setCurrentUser(liveUser);
        localStorage.setItem('nobicare_user', JSON.stringify(liveUser));
        localStorage.setItem('hospital_active_user', JSON.stringify(liveUser));
        return liveUser;
      }
    } catch {
      // Priority 2: Fall back to verified nobicare_user token session
      try {
        const stored =
          localStorage.getItem('nobicare_user') ||
          localStorage.getItem('hospital_active_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          setCurrentUser(parsed);
          return parsed;
        }
      } catch {
        // storage empty
      }
    }
    return null;
  }, []);

  // 2. Fetch live OPD Queue & requests strictly from PostgreSQL API
  const loadState = useCallback(async () => {
    await syncUserSession();

    try {
      const [queueRes, reqsRes] = await Promise.allSettled([
        queueService.getActiveQueue(),
        queueService.getRequests()
      ]);

      let isApiHealthy = false;

      if (queueRes.status === 'fulfilled' && Array.isArray(queueRes.value)) {
        setOpdQueue(queueRes.value);
        isApiHealthy = true;
      } else {
        setOpdQueue([]);
      }

      if (reqsRes.status === 'fulfilled' && Array.isArray(reqsRes.value)) {
        setTokenRequests(reqsRes.value);
        isApiHealthy = true;
      } else {
        setTokenRequests([]);
      }

      setBackendOnline(isApiHealthy);
    } catch (apiErr) {
      setBackendOnline(false);
      setOpdQueue([]);
      setTokenRequests([]);
      console.warn('[PatientTokenPage] Live sync failed:', apiErr?.message);
    }
  }, [syncUserSession]);

  useEffect(() => {
    loadState();
    const interval = setInterval(loadState, 5000); // 5s live polling
    return () => clearInterval(interval);
  }, [loadState]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadState();
    setTimeout(() => setIsRefreshing(false), 450);
  };

  // Robust patient identity resolution (reads camelCase and snake_case from DB)
  const activeMrn = useMemo(() => {
    const raw =
      currentUser?.mrn ||
      currentUser?.patientMrn ||
      currentUser?.staffOrMrnId ||
      currentUser?.staff_or_mrn_id ||
      '';
    return String(raw).trim().toUpperCase();
  }, [currentUser]);

  const activeFullName = useMemo(() => {
    return (
      currentUser?.fullName ||
      currentUser?.full_name ||
      currentUser?.name ||
      currentUser?.username ||
      'Patient'
    );
  }, [currentUser]);

  const activeName = useMemo(() => {
    return String(activeFullName).trim().toLowerCase();
  }, [activeFullName]);

  const getSafeTokenNumber = (item) => {
    if (!item) return 'OPD-000';
    return String(
      item.tokenNumber || item.token || item.token_number || item.id || 'OPD-000'
    );
  };

  // Match active token strictly against the currently logged-in patient
  const myActiveToken = useMemo(() => {
    if (!opdQueue || opdQueue.length === 0) return null;

    return (
      opdQueue.find((q) => {
        const qMrn = String(q.mrn || q.patientMrn || q.patient_mrn || '').trim().toUpperCase();
        const qName = String(q.patientName || q.patient_name || q.name || '').trim().toLowerCase();

        const mrnMatches = activeMrn && qMrn && qMrn === activeMrn;
        const nameMatches = activeName && qName && (qName === activeName || activeName.includes(qName));

        const status = String(q.status || '').toUpperCase();
        return (mrnMatches || nameMatches) && status !== 'CANCELLED' && status !== 'COMPLETED';
      }) || null
    );
  }, [opdQueue, activeMrn, activeName]);

  // Match pending booking request strictly against the currently logged-in patient
  const myPendingRequest = useMemo(() => {
    if (!tokenRequests || tokenRequests.length === 0) return null;
    return tokenRequests.find((r) => {
      const rMrn = String(r.mrn || r.patient_mrn || '').trim().toUpperCase();
      const rName = String(r.patientName || r.patient_name || '').trim().toLowerCase();
      const status = String(r.status || '').toUpperCase();
      return (
        status === 'PENDING' &&
        ((activeMrn && rMrn === activeMrn) || (activeName && rName === activeName))
      );
    });
  }, [tokenRequests, activeMrn, activeName]);

  // Live Queue Analytics & Line Counting
  const queueStats = useMemo(() => {
    const list = Array.isArray(opdQueue) ? opdQueue : [];
    const dept = myActiveToken?.department || myActiveToken?.dept;
    const filtered = dept ? list.filter((q) => (q.department || q.dept) === dept) : list;
    const activeList = filtered.length > 0 ? filtered : list;

    const waitingTokens = activeList.filter(
      (q) => String(q.status || 'WAITING').toUpperCase() === 'WAITING'
    );

    let patientsAhead = 0;
    let isCurrentlyServing = false;

    if (myActiveToken) {
      const myTokenStr = getSafeTokenNumber(myActiveToken);
      const myStatus = String(myActiveToken.status || '').toUpperCase();
      isCurrentlyServing =
        myStatus === 'IN_CONSULTATION' || myStatus === 'IN CONSULTATION';
      const myIdx = waitingTokens.findIndex((q) => getSafeTokenNumber(q) === myTokenStr);
      patientsAhead = myIdx >= 0 ? myIdx : 0;
    }

    return {
      patientsAhead,
      totalInLine: waitingTokens.length,
      isCurrentlyServing,
      deptQueue: activeList
    };
  }, [opdQueue, myActiveToken]);

  // Submit Request directly to FastAPI Backend
  const handleSendRequestToReception = async (e) => {
    e.preventDefault();
    if (!symptomsDescription.trim()) return;

    setIsSubmittingRequest(true);

    const newRequest = {
      mrn: activeMrn || 'MRN-PENDING',
      patientName: activeFullName,
      patient_name: activeFullName,
      phone: currentUser?.phone || '',
      symptoms: symptomsDescription.trim(),
      rawSymptoms: [symptomsDescription.trim()],
      preferredDoctor:
        selectedDoctorPreference === 'ANY'
          ? 'No Preference (Receptionist Assigns Available Doctor)'
          : selectedDoctorPreference,
      urgency: urgencySelection.toUpperCase(),
      status: 'PENDING'
    };

    try {
      await queueService.createRequest(newRequest);
      setRequestSentNotice(true);
      setSymptomsDescription('');
      setTimeout(() => setRequestSentNotice(false), 3500);
      await loadState();
    } catch (apiErr) {
      console.error('[PatientTokenPage] API request submission error:', apiErr);
      alert('Could not submit request to reception desk. Please try again.');
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleChipClick = (symptom) => {
    if (symptomsDescription.includes(symptom)) return;
    setSymptomsDescription((prev) => (prev ? `${prev}, ${symptom}` : symptom));
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-800 antialiased p-6 lg:p-8 space-y-8 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Top Header */}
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
            <span className="font-semibold text-slate-800 capitalize">
              {activeFullName}
            </span>{' '}
            • <span className="tabular-nums font-mono">{activeMrn || 'MRN-PENDING'}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleManualRefresh}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 transition-all ${
              isRefreshing ? 'opacity-70' : ''
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`}
            />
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
        {/* Left Column: ACTIVE TOKEN OR PENDING REVIEW OR BOOKING REQUEST FORM */}
        <div className="lg:col-span-7 space-y-6">
          {myActiveToken ? (
            /* STATE 1: Patient HAS an Active OPD Token */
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
                    queueStats.isCurrentlyServing
                      ? 'bg-amber-400 text-amber-950 animate-pulse'
                      : String(myActiveToken.status).toUpperCase() === 'COMPLETED'
                      ? 'bg-emerald-400 text-emerald-950'
                      : 'bg-teal-500/30 text-teal-100 border border-teal-400/30'
                  }`}
                >
                  {queueStats.isCurrentlyServing
                    ? 'In Consultation'
                    : String(myActiveToken.status).toUpperCase() === 'COMPLETED'
                    ? 'Consultation Done'
                    : 'In Waiting Queue'}
                </span>
              </div>

              <div className="p-6 sm:p-8 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                  <div>
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block mb-1">
                      Your Token Number
                    </span>
                    <div className="text-4xl sm:text-5xl font-extrabold text-teal-900 tracking-tight tabular-nums">
                      {getSafeTokenNumber(myActiveToken)}
                    </div>
                    <span className="text-xs text-slate-500 mt-1 block">
                      Issued for{' '}
                      <span className="font-semibold text-slate-700 capitalize">
                        {myActiveToken.patientName || myActiveToken.patient_name || activeFullName}
                      </span>{' '}
                      • Front Desk Reception
                    </span>
                  </div>

                  <div className="bg-teal-50/70 border border-teal-100/90 rounded-2xl p-4 sm:text-right min-w-[200px]">
                    <span className="text-xs font-semibold text-teal-800 uppercase tracking-wider block mb-1">
                      Estimated Window
                    </span>
                    <div className="text-2xl font-bold text-teal-950 tabular-nums">
                      {myActiveToken.estimatedTime || myActiveToken.estimated_time || '10 Mins'}
                    </div>
                    <span className="text-xs text-teal-700/80 mt-0.5 flex items-center sm:justify-end gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {queueStats.isCurrentlyServing
                        ? 'With Attending Doctor Now'
                        : `~ ${queueStats.patientsAhead * 10 + 5} mins estimated`}
                    </span>
                  </div>
                </div>

                {/* Queue Position Card */}
                <div
                  className={`p-5 rounded-2xl border ${
                    queueStats.isCurrentlyServing
                      ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                      : queueStats.patientsAhead === 0
                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        queueStats.isCurrentlyServing
                          ? 'bg-amber-500 text-white'
                          : queueStats.patientsAhead === 0
                          ? 'bg-emerald-600 text-white'
                          : 'bg-teal-700 text-white'
                      }`}
                    >
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-semibold">
                        {queueStats.isCurrentlyServing
                          ? 'Your Token is Currently Being Attended!'
                          : queueStats.patientsAhead === 0
                          ? 'You are NEXT in Line!'
                          : `${queueStats.patientsAhead} Patient${
                              queueStats.patientsAhead > 1 ? 's' : ''
                            } Ahead of You`}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {queueStats.isCurrentlyServing
                          ? 'Please proceed directly inside ' +
                            (myActiveToken.chamber || myActiveToken.room || 'Room 302') +
                            '.'
                          : queueStats.patientsAhead === 0
                          ? 'Please stand outside consultation ' +
                            (myActiveToken.chamber || myActiveToken.room || 'Room 302') +
                            '.'
                          : 'Please remain seated in the OPD waiting lounge. The duty nurse will announce your token.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Assigned Doctor & Chamber Details */}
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
                          {myActiveToken.doctorName ||
                            myActiveToken.doctor ||
                            myActiveToken.doctor_name ||
                            'Dr. Sarah Jenkins, MD'}
                        </h4>
                      </div>
                    </div>
                    <span className="inline-block text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md mt-1">
                      {myActiveToken.department || myActiveToken.dept || 'Cardiology & Internal Medicine'}
                    </span>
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
                          {myActiveToken.chamber ||
                            myActiveToken.room ||
                            myActiveToken.roomAssigned ||
                            'Room 302 • 3rd Floor East'}
                        </h4>
                      </div>
                    </div>
                    <span className="inline-block text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md mt-1">
                      Main OPD Block
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : myPendingRequest ? (
            /* STATE 2: Patient REQUESTED an Appointment, Receptionist is assigning doctor */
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
                  Your request has reached Front Desk Reception. The receptionist is matching your symptoms to an active duty doctor and assigning your consultation room.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/60 text-xs text-amber-900 max-w-md mx-auto text-left space-y-2">
                <div className="flex justify-between">
                  <span className="text-amber-700 font-medium">Symptoms / Complaint:</span>
                  <span className="font-bold text-right max-w-[200px] truncate">
                    {myPendingRequest.symptoms}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-700 font-medium">Doctor Preference:</span>
                  <span className="font-bold text-right">
                    {myPendingRequest.preferredDoctor || myPendingRequest.preferred_doctor}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-700 font-medium">Requested At:</span>
                  <span className="font-bold tabular-nums">
                    {myPendingRequest.requestedAt || myPendingRequest.requested_at}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200/70 text-xs text-teal-900 max-w-md mx-auto flex items-center gap-2 text-left">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <span>As soon as the receptionist assigns your doctor, this screen will instantly change into your official live token!</span>
              </div>
            </div>
          ) : (
            /* STATE 3: Patient has NO active token and NO pending request -> Show symptom booking form */
            <div className="bg-white rounded-3xl border border-slate-200/90 p-7 sm:p-8 shadow-xs space-y-6">
              <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 font-bold">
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

              {requestSentNotice && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Your consultation request was submitted to the receptionist desk successfully!</span>
                </div>
              )}

              {/* Quick Symptom Chips */}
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
                      Doctor Preference (Optional)
                    </label>
                    <select
                      value={selectedDoctorPreference}
                      onChange={(e) => setSelectedDoctorPreference(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white outline-none cursor-pointer"
                    >
                      <option value="ANY">No Preference — Receptionist Assign Available Doctor</option>
                      <option value="Dr. Sarah Jenkins, MD">Dr. Sarah Jenkins, MD (Cardiology & Internal Medicine)</option>
                    </select>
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

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmittingRequest}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors shadow-xs shadow-rose-600/20 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSubmittingRequest ? 'Transmitting Request...' : 'Send Request to Receptionist'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Right Column: LIVE CLINIC QUEUE BOARD */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Live Clinic Queue ({queueStats.deptQueue.length})
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-medium tabular-nums">
                {queueStats.totalInLine} Waiting in Line
              </span>
            </div>

            {queueStats.deptQueue.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No active tokens in queue at the moment.
              </div>
            ) : (
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {queueStats.deptQueue.map((item, idx) => {
                  const tokenStr = getSafeTokenNumber(item);
                  const isMe = myActiveToken && getSafeTokenNumber(myActiveToken) === tokenStr;
                  const itemStatus = String(item.status || 'WAITING').toUpperCase();
                  const isServing =
                    itemStatus === 'IN_CONSULTATION' || itemStatus === 'IN CONSULTATION';
                  const isDone = itemStatus === 'COMPLETED';

                  return (
                    <div
                      key={item.id || idx}
                      className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isMe
                          ? 'bg-teal-50/80 border-teal-300 ring-2 ring-teal-600/20'
                          : isServing
                          ? 'bg-amber-50/50 border-amber-200'
                          : isDone
                          ? 'bg-slate-50/50 border-slate-200/60 opacity-60'
                          : 'bg-white border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs tabular-nums ${
                            isMe
                              ? 'bg-teal-700 text-white shadow-xs'
                              : isServing
                              ? 'bg-amber-500 text-white'
                              : isDone
                              ? 'bg-slate-200 text-slate-600'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tokenStr.replace('OPD-', '#')}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800 capitalize">
                              {isMe
                                ? `You (${item.patientName || item.patient_name || activeFullName})`
                                : item.patientName || item.patient_name || 'Patient'}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-teal-700 text-white">
                                YOU
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 block tabular-nums">
                            {tokenStr} • Est: {item.estimatedTime || item.estimated_time || '10 mins'}
                          </span>
                        </div>
                      </div>

                      <div>
                        {isServing ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                            Inside
                          </span>
                        ) : isDone ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            <CheckCircle2 className="w-3 h-3 text-slate-500" />
                            Done
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            <Clock className="w-3 h-3 text-slate-400" />
                            Waiting
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}