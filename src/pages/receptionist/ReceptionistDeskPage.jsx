import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserPlus,
  Search,
  Ticket,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Sparkles,
  Building,
  UserCheck,
  Zap,
  Phone,
  User,
  Mail,
  KeyRound,
  Check,
  Copy,
  RefreshCw,
  Calendar,
  Eye,
  EyeOff
} from 'lucide-react';
import { authService, queueService, opsService } from '../../services/api';
import { patientService } from '../../services/patientService';




const API_BASE_URL = 'http://localhost:8000';




const DEFAULT_DOCTORS = [
  { name: 'Dr. Sarah Jenkins, MD', dept: 'Cardiology & Internal Medicine', department: 'Cardiology & Internal Medicine', room: 'Room 302', chamber: 'Room 302', fee: 500 },
  { name: 'Dr. Robert Taylor, MS', dept: 'Orthopedics & Sports Medicine', department: 'Orthopedics & Sports Medicine', room: 'Room 204', chamber: 'Room 204', fee: 600 },
  { name: 'Dr. Emily Patel, MD', dept: 'Pediatrics & Child Wellness', department: 'Pediatrics & Child Wellness', room: 'Room 108', chamber: 'Room 108', fee: 450 },
  { name: 'Dr. Marcus Vance, MD', dept: 'Emergency & General Medicine', department: 'Emergency & General Medicine', room: 'ER Bay 01', chamber: 'ER Bay 01', fee: 750 },
  { name: 'Dr. Catherine Mitchell, MD', dept: 'Family Medicine & Health Check', department: 'Family Medicine & Health Check', room: 'Room 102', chamber: 'Room 102', fee: 400 }
];




const CLOSED_STATUSES = ['COMPLETED', 'CANCELLED', 'DISCHARGED'];




// Relation options for the relative or partner field
const ATTENDANT_RELATIONS = [
  'Father',
  'Mother',
  'Husband',
  'Wife',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Friend',
  'Other'
];




// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------




const buildDoctorValue = (doc) =>
  `${doc.name} (${doc.dept || doc.department} - ${doc.room || doc.chamber})`;




const unwrapList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};




const getAuthToken = () =>
  localStorage.getItem('nobicare_token') || localStorage.getItem('hospital_access_token') || '';




// Full OPD list, including COMPLETED tokens (the active-queue endpoint hides them)
const fetchFullOpdQueue = async () => {
  const res = await fetch(`${API_BASE_URL}/api/ops/opd-tokens`, {
    headers: { Authorization: `Bearer ${getAuthToken()}` }
  });
  if (!res.ok) {
    const err = new Error(`/api/ops/opd-tokens returned ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
};




const todayIsoLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time




const ageFromDob = (dob) => {
  if (!dob) return null;
  const parsed = new Date(`${String(dob).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) age -= 1;
  return age;
};




// Turns "2026-11-28T12:54:48.613958" into "12:54"
const formatTime = (value) => {
  if (!value) return '—';
  const match = String(value).match(/T(\d{2}:\d{2})/);
  return match ? match[1] : String(value);
};




// Indian rupees with Indian digit grouping: ₹1,25,000
const formatRupees = (value) =>
  `₹${(Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })}`;




const isClosedStatus = (status) =>
  CLOSED_STATUSES.includes(String(status || '').toUpperCase());




// "DISPATCHED TO ER" / "DISPATCHED_TO_ER" -> "Dispatched To Er"
const prettyStatus = (status) =>
  String(status || 'WAITING')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());




const statusTextClass = (status) => {
  const s = String(status || '').toUpperCase();
  if (s === 'COMPLETED' || isClosedStatus(s)) return 'text-slate-400';
  if (s === 'IN_CONSULTATION') return 'text-blue-600';
  if (s.includes('DISPATCHED') || s.includes('EMERGENCY')) return 'text-rose-600';
  return 'text-emerald-600';
};




// FastAPI returns 422 errors as a list in detail[]. Show the field and message.
const getErrorMessage = (err) => {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = (d.loc || []).slice(1).join('.');
        return field ? `${field}: ${d.msg}` : d.msg;
      })
      .join('; ');
  }
  if (typeof detail === 'string') return detail;
  return err?.message || 'Unknown error';
};




const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);




const normalizeQueueItem = (item, idx) => {
  const token = item.tokenNumber || item.token || `TK-${idx + 1}`;
  const name = item.patientName || item.name || 'Patient';
  const mrn = item.mrn || item.patientMrn || 'MRN-000000';
  const doctor = item.doctorName || item.doctor || 'Dr. Sarah Jenkins';
  const room = item.chamber || item.room || 'Room 302';
  return {
    ...item,
    id: item.id || token,
    token,
    tokenNumber: token,
    name,
    patientName: name,
    mrn,
    patientMrn: mrn,
    doctor,
    doctorName: doctor,
    department: item.department || 'Internal Medicine',
    room,
    chamber: room,
    fee: item.fee ?? item.consultationFee ?? 500,
    status: String(item.status || 'WAITING').toUpperCase(),
    priority: item.priority || 'Routine',
    time: formatTime(item.tokenIssuedAt || item.time)
  };
};





export default function ReceptionistDeskPage() {
  const navigate = useNavigate();



  const [toast, setToast] = useState(null);
  const [backendOnline, setBackendOnline] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [dutyDoctors, setDutyDoctors] = useState(DEFAULT_DOCTORS);
  const [opdQueue, setOpdQueue] = useState([]);




  // Real-time KPI stats from the database
  const [kpiStats, setKpiStats] = useState({
    totalIntakeToday: 0,
    collectedConsultFees: 0,
    activeDoctorsOnDuty: 5,
    avgWaitingWindow: '10 Mins'
  });




  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [activeTab, setActiveTab] = useState('register'); // 'register' | 'opd_queue' | 'print_token'
  const [lastIssuedToken, setLastIssuedToken] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);




  // Registration form state
  const emptyForm = {
    fullName: '',
    dob: '',
    gender: 'Male',
    phone: '',
    email: '',
    bloodGroup: 'O+',
    attendantName: '',
    attendantRelation: '',
    attendantPhone: '',
    assignedDoctor: buildDoctorValue(DEFAULT_DOCTORS[0]),
    chiefComplaint: '',
    isEmergency: false,
    consultationFee: '500',
    existingMrn: ''
  };
  const [formData, setFormData] = useState(emptyForm);




  // Live phone lookup (from the database, via /api/patients/search)
  const [phoneMatches, setPhoneMatches] = useState([]);
  const [lookupStatus, setLookupStatus] = useState('idle'); // idle | searching | found | none | error





  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };





  // Load queue, doctors, and KPIs from the backend
  const loadLiveState = useCallback(async () => {
    try {
      const [fullQueueRes, activeQueueRes, doctorsRes, kpisRes] = await Promise.allSettled([
        fetchFullOpdQueue(),
        queueService.getActiveQueue(),
        opsService.getDoctorsOnDuty(),
        opsService.getHospitalKpis()
      ]);




      let isApiHealthy = false;




      // 1. OPD queue: full list first, active list as fallback
      let queueSource = null;
      if (fullQueueRes.status === 'fulfilled') {
        queueSource = fullQueueRes.value;
        setSessionExpired(false);
      } else {
        const fullErr = fullQueueRes.reason;
        const activeErr = activeQueueRes.status === 'rejected' ? activeQueueRes.reason : null;
        const authFailed =
          fullErr?.status === 401 || activeErr?.response?.status === 401;



        console.warn('[ReceptionistDeskPage] Full OPD list failed:', fullErr?.message);
        if (authFailed) setSessionExpired(true);



        if (activeQueueRes.status === 'fulfilled') queueSource = activeQueueRes.value;
      }
      if (queueSource !== null) {
        setOpdQueue(unwrapList(queueSource).map(normalizeQueueItem));
        isApiHealthy = true;
      }




      // 2. Doctors on duty
      if (doctorsRes.status === 'fulfilled') {
        const docs = unwrapList(doctorsRes.value);
        if (docs.length > 0) {
          setDutyDoctors(
            docs.map((d) => ({
              name: d.name || d.fullName || 'Dr. Sarah Jenkins, MD',
              dept: d.department || d.dept || 'Internal Medicine & Cardiology',
              department: d.department || d.dept || 'Internal Medicine & Cardiology',
              room: d.chamber || d.room || 'Room 302',
              chamber: d.chamber || d.room || 'Room 302',
              fee: typeof d.fee === 'number' ? d.fee : (parseFloat(d.consultationFee) || 500)
            }))
          );
          isApiHealthy = true;
        }
      }




      // 3. KPIs
      if (kpisRes.status === 'fulfilled' && kpisRes.value) {
        setKpiStats({
          totalIntakeToday: kpisRes.value.totalIntakeToday ?? kpisRes.value.totalPatients ?? 0,
          collectedConsultFees: kpisRes.value.collectedConsultFees ?? kpisRes.value.totalRevenue ?? 0,
          activeDoctorsOnDuty: kpisRes.value.activeDoctorsOnDuty ?? dutyDoctors.length,
          avgWaitingWindow: kpisRes.value.avgWaitingWindow || '10 Mins'
        });
        isApiHealthy = true;
      }




      setBackendOnline(isApiHealthy);
    } catch (e) {
      setBackendOnline(false);
      console.warn('[ReceptionistDeskPage] Error syncing live state:', e);
    }
  }, [dutyDoctors.length]);





  // Initial load and poll every 8 seconds
  useEffect(() => {
    loadLiveState();
    const interval = setInterval(loadLiveState, 8000);
    return () => clearInterval(interval);
  }, [loadLiveState]);





  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadLiveState();
    setTimeout(() => setIsRefreshing(false), 450);
  };





  // Phone changes. If a profile was applied, the details that came from it are cleared,
  // so the previous patient's name, DOB, gender, blood group and email cannot carry over.
  // Attendant fields are typed by reception, so they are not touched here.
  const handlePhoneChange = (value) => {
    setFormData((prev) => {
      if (!prev.existingMrn) return { ...prev, phone: value };
      return {
        ...prev,
        phone: value,
        fullName: '',
        dob: '',
        gender: 'Male',
        bloodGroup: 'O+',
        email: '',
        existingMrn: ''
      };
    });
  };





  // Live phone lookup: 7+ digits, debounced 300ms. Stale responses are ignored.
  useEffect(() => {
    const digits = formData.phone.replace(/\D/g, '');




    if (digits.length < 7) {
      setPhoneMatches([]);
      setLookupStatus('idle');
      return;
    }




    setLookupStatus('searching');
    let cancelled = false;




    const timer = setTimeout(async () => {
      try {
        const matches = await patientService.searchByPhone(digits);
        if (cancelled) return;




        if (Array.isArray(matches) && matches.length > 0) {
          setPhoneMatches(matches);
          setLookupStatus('found');
        } else {
          setPhoneMatches([]);
          setLookupStatus('none');
        }
      } catch (err) {
        if (cancelled) return;
        console.warn('[ReceptionistDeskPage] Phone lookup failed:', err?.message);
        setPhoneMatches([]);
        setLookupStatus('error');
      }
    }, 300);




    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.phone]);





  // Auto-fill from an existing database record. The email is never copied:
  // an existing account keeps its own email, and the receptionist cannot change it here.
  // Attendant fields are never auto-filled either.
  const handleApplyExistingProfile = (prof) => {
    setFormData((prev) => ({
      ...prev,
      fullName: prof.name || prev.fullName,
      dob: prof.dob || prev.dob,
      gender: prof.gender || prev.gender,
      bloodGroup: prof.bloodGroup || prev.bloodGroup,
      email: '',
      phone: prof.phone || prev.phone,
      existingMrn: prof.mrn || ''
    }));
    showToast(`Profile applied: ${prof.name} (${prof.mrn})`, 'info');
  };





  // Call In / Complete. Uses the unique queue ID so the backend updates exactly one row.
  const handleUpdateStatus = async (item, newStatus) => {
    const key = item.id || item.token;
    try {
      await queueService.updateQueueStatus(key, newStatus);
      showToast(`${item.token} is now ${prettyStatus(newStatus)}`, 'info');
      await loadLiveState();
    } catch (err) {
      const msg = getErrorMessage(err);
      console.warn('[ReceptionistDeskPage] Status update failed:', msg);
      showToast(`Could not update ${item.token}: ${msg}`, 'danger');
    }
  };





  // Registration & token issuance
  const handleRegisterPatient = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const isReturningPatient = Boolean(formData.existingMrn);




    if (!formData.fullName.trim() || !formData.dob || !formData.phone.trim()) {
      const msg = 'Full name, date of birth, and phone number are required.';
      setSubmitError(msg);
      showToast(msg, 'danger');
      return;
    }




    // Phone lookup guard. For a new patient, the backend matches by phone and reuses
    // any existing record silently. So block until the receptionist has either applied
    // the match, or confirmed there is none.
    const phoneDigits = formData.phone.replace(/\D/g, '');
    if (!isReturningPatient && phoneDigits.length >= 7) {
      let lookupMsg = '';
      if (lookupStatus === 'searching') {
        lookupMsg = 'Phone lookup is still running. Wait a moment, then register again.';
      } else if (lookupStatus === 'error') {
        lookupMsg = 'Phone lookup failed, so existing records cannot be checked. Check that the backend is running, then try again.';
      } else if (phoneMatches.length > 0) {
        lookupMsg = 'An existing record matches this phone number. Click Auto-Fill Details to use it, or change the phone number.';
      }
      if (lookupMsg) {
        setSubmitError(lookupMsg);
        showToast(lookupMsg, 'danger');
        return;
      }
    }




    // Attendant phone: blank is allowed, but if filled it needs 7+ digits
    const attendantPhoneRaw = formData.attendantPhone.trim();
    if (attendantPhoneRaw && attendantPhoneRaw.replace(/\D/g, '').length < 7) {
      const msg = 'Relative or partner phone must have at least 7 digits. Correct it or leave it blank.';
      setSubmitError(msg);
      showToast(msg, 'danger');
      return;
    }




    const age = ageFromDob(formData.dob);
    if (age === null || age < 0 || age > 120) {
      const msg = 'Date of birth is not valid.';
      setSubmitError(msg);
      showToast(msg, 'danger');
      return;
    }




    const emailValue = formData.email.trim();
    if (!isReturningPatient && emailValue && !isValidEmail(emailValue)) {
      const msg = 'Email address is not valid. Enter it as name@example.com, or leave it blank.';
      setSubmitError(msg);
      showToast(msg, 'danger');
      return;
    }




    const matchedDoc =
      dutyDoctors.find((d) => buildDoctorValue(d) === formData.assignedDoctor) ||
      dutyDoctors[0] ||
      DEFAULT_DOCTORS[0];




    const payload = {
      fullName: formData.fullName.trim(),
      phone: formData.phone.trim(),
      dob: formData.dob,
      gender: formData.gender,
      bloodGroup: formData.bloodGroup,
      allergies: [],
      chiefComplaint: formData.chiefComplaint.trim(),
      assignedDoctor: matchedDoc.name,
      department: matchedDoc.department || matchedDoc.dept,
      room: matchedDoc.room || matchedDoc.chamber,
      consultationFee: parseFloat(formData.consultationFee) || matchedDoc.fee,
      isEmergency: Boolean(formData.isEmergency),
      priority: 'Routine'
    };
    // Only a new patient sends an email. A returning patient keeps the email on their account.
    if (!isReturningPatient && emailValue) payload.email = emailValue;




    // Attendant fields: sent only when filled in. Blank keeps the stored value for returning patients.
    const attendantName = formData.attendantName.trim();
    const attendantRelation = formData.attendantRelation.trim();
    if (attendantName) payload.attendantName = attendantName;
    if (attendantRelation) payload.attendantRelation = attendantRelation;
    if (attendantPhoneRaw) payload.attendantPhone = attendantPhoneRaw;




    setIsSubmitting(true);




    let data;
    try {
      const response = await authService.createPatientIntake(payload);
      data = response?.data ?? response;
    } catch (err) {
      const msg = `Registration failed: ${getErrorMessage(err)}`;
      console.warn('[ReceptionistDeskPage] Intake failed:', err);
      setSubmitError(msg);
      showToast(msg, 'danger');
      setIsSubmitting(false);
      return; // Stay on the form. Do not show a slip.
    }




    const isNew = Boolean(data?.isNewPatient);
    const tokenNumber = data?.tokenNumber || data?.token;
    const patientName = data?.fullName || payload.fullName;




    const slip = {
      token: tokenNumber,
      tokenNumber,
      mrn: data?.mrn,
      patientMrn: data?.mrn,
      name: patientName,
      patientName,
      ageGender: `${age} Y/O • ${formData.gender}`,
      phone: payload.phone,
      doctor: data?.doctorName || matchedDoc.name,
      doctorName: data?.doctorName || matchedDoc.name,
      room: data?.chamber || payload.room,
      chamber: data?.chamber || payload.room,
      fee: data?.fee ?? payload.consultationFee,
      time: formatTime(new Date().toISOString()),
      priority: payload.isEmergency ? 'Critical (ER)' : 'Normal',
      status: data?.queueStatus || 'WAITING',
      isNewPatient: isNew,
      credentials: isNew && data?.temporaryPassword
        ? { username: data.username, password: data.temporaryPassword }
        : null,
      existingUsername: !isNew ? data?.username : null
    };




    setLastIssuedToken(slip);
    setFormData({
      ...emptyForm,
      assignedDoctor: buildDoctorValue(dutyDoctors[0] || DEFAULT_DOCTORS[0])
    });
    setPhoneMatches([]);
    setLookupStatus('idle');
    setIsSubmitting(false);




    // Reload from the database (the source of truth)
    await loadLiveState();




    showToast(
      isNew
        ? `Registered. MRN: ${slip.mrn} • Token: ${slip.token}`
        : `Existing patient recognised. Token: ${slip.token}`,
      'success'
    );
    setActiveTab('print_token');
  };





  const copyCredentials = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    showToast('Copied to clipboard', 'info');
    setTimeout(() => setCopiedKey(null), 2000);
  };





  const handleSignInAgain = () => {
    localStorage.removeItem('nobicare_token');
    localStorage.removeItem('hospital_access_token');
    localStorage.removeItem('nobicare_user');
    localStorage.removeItem('hospital_active_user');
    navigate('/login');
  };





  // Active tokens by default; completed ones only when the toggle is on
  const visibleQueue = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return opdQueue.filter((item) => {
      if (!showCompleted && isClosedStatus(item.status)) return false;
      const name = String(item.name || item.patientName || '').toLowerCase();
      const mrn = String(item.mrn || item.patientMrn || '').toLowerCase();
      const token = String(item.token || item.tokenNumber || '').toLowerCase();
      const doctor = String(item.doctor || item.doctorName || '').toLowerCase();
      const phone = String(item.phone || '').toLowerCase();
      return name.includes(q) || mrn.includes(q) || token.includes(q) || doctor.includes(q) || phone.includes(q);
    });
  }, [opdQueue, searchQuery, showCompleted]);




  const activeCount = useMemo(
    () => opdQueue.filter((item) => !isClosedStatus(item.status)).length,
    [opdQueue]
  );




  const collectedFees = useMemo(() => {
    if (kpiStats.collectedConsultFees > 0) return kpiStats.collectedConsultFees;
    return opdQueue.reduce((acc, curr) => acc + (Number(curr.fee) || 0), 0);
  }, [kpiStats.collectedConsultFees, opdQueue]);




  const dobAge = ageFromDob(formData.dob);
  const isReturningPatient = Boolean(formData.existingMrn);





  return (
    <div className="flex-1 flex flex-col min-w-0 font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-900 space-y-6">
      {/* Toast Alert */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div
            className={`${
              toast.type === 'danger'
                ? 'bg-red-600'
                : toast.type === 'info'
                ? 'bg-slate-900'
                : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2.5 pointer-events-auto border border-white/20`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            <span>{toast.message}</span>
          </div>
        </div>
      )}




      {/* Session expired banner */}
      {sessionExpired && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-bold text-red-700">
            Your session has expired or belongs to another account. Sign in again to load the live queue.
          </div>
          <button
            type="button"
            onClick={handleSignInAgain}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
          >
            Sign in again
          </button>
        </div>
      )}




      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-extrabold text-red-600 uppercase tracking-widest mb-1">
            <Building className="w-4 h-4 text-red-600 stroke-[2.5]" />
            <span>Hospital Front Desk & Admissions Gateway</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight leading-tight">
            Receptionist Command Center
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Register walk-in patients, auto-lookup phone records, provision portal logins, and allocate live OPD tokens.
          </p>
        </div>




        <div className="flex items-center gap-2">
          {!backendOnline && (
            <span className="text-xs font-bold text-red-600">Backend offline</span>
          )}




          <button
            onClick={handleManualRefresh}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 transition-all ${
              isRefreshing ? 'opacity-70' : ''
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>




          <div className="flex items-center gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl self-start md:self-auto border border-slate-200">
            <button
              onClick={() => setActiveTab('register')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <UserPlus className="w-4 h-4 text-red-600 stroke-[2.5]" />
              <span>Intake & Register</span>
            </button>




            <button
              onClick={() => setActiveTab('opd_queue')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                activeTab === 'opd_queue'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Ticket className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
              <span>Live OPD Queue ({activeCount})</span>
            </button>
          </div>
        </div>
      </div>




      {/* KPI Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <span className="text-slate-500 text-[11px] font-extrabold uppercase tracking-wider">
            Total Intake Today
          </span>
          <div className="text-2xl sm:text-3xl font-black text-slate-950 mt-1 tracking-tight tabular-nums">
            {kpiStats.totalIntakeToday > 0 ? kpiStats.totalIntakeToday : opdQueue.length} Patients
          </div>
          <span className="text-[11px] font-bold text-emerald-600 mt-1 block">
            Institutional MRNs Active
          </span>
        </div>




        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <span className="text-slate-500 text-[11px] font-extrabold uppercase tracking-wider">
            Active Doctors on Duty
          </span>
          <div className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 tracking-tight tabular-nums">
            {dutyDoctors.length} Clinicians
          </div>
          <span className="text-[11px] font-bold text-slate-500 mt-1 block">
            Live Ward & OPD Rosters
          </span>
        </div>




        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <span className="text-slate-500 text-[11px] font-extrabold uppercase tracking-wider">
            Avg Waiting Window
          </span>
          <div className="text-2xl sm:text-3xl font-black text-blue-600 mt-1 tracking-tight tabular-nums">
            {kpiStats.avgWaitingWindow}
          </div>
          <span className="text-[11px] font-bold text-slate-500 mt-1 block">
            OPD Flow Nominal
          </span>
        </div>




        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
          <span className="text-slate-500 text-[11px] font-extrabold uppercase tracking-wider">
            Collected Consult Fees
          </span>
          <div className="text-2xl sm:text-3xl font-black text-amber-600 mt-1 tracking-tight tabular-nums">
            {formatRupees(collectedFees)}
          </div>
          <span className="text-[11px] font-bold text-slate-500 mt-1 block">
            Auto-posted to Ledger
          </span>
        </div>
      </div>




      {/* VIEW 1: PATIENT INTAKE FORM */}
      {activeTab === 'register' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                  Walk-In Patient Registration & Intake
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  Instant phone lookup, automatic MRN & credential generation, and doctor room routing
                </p>
              </div>
              <span className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[11px] font-extrabold">
                Counter 03 Active
              </span>
            </div>




            {/* Database phone lookup results */}
            {phoneMatches.length > 0 && (
              <div className="mb-5 space-y-2">
                {phoneMatches.map((m) => {
                  const isApplied = formData.existingMrn === m.mrn;
                  return (
                    <div
                      key={m.mrn}
                      className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-800 flex items-center justify-center font-bold shrink-0">
                          <Sparkles className="w-5 h-5 text-amber-700" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-200 text-amber-900 px-2 py-0.5 rounded">
                              Existing Record Detected
                            </span>
                            <span className="text-xs font-black text-slate-950">{m.name}</span>
                          </div>
                          <span className="text-[11px] text-slate-600 font-medium tabular-nums">
                            {m.mrn} • {m.gender || 'Gender N/A'} ({m.age ?? 'N/A'} Y/O) • {m.phone}
                          </span>
                        </div>
                      </div>




                      <button
                        type="button"
                        disabled={isApplied}
                        onClick={() => handleApplyExistingProfile(m)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold shadow-xs transition flex items-center gap-1.5 whitespace-nowrap self-end sm:self-auto ${
                          isApplied
                            ? 'bg-emerald-600 text-white cursor-default'
                            : 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>{isApplied ? 'Applied' : 'Auto-Fill Details'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}




            <form onSubmit={handleRegisterPatient} className="space-y-4 text-xs">
              {/* Row 1: Phone & Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Phone / Mobile Number * (Live Search)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      placeholder="e.g. 5559021101"
                      value={formData.phone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-3.5 py-3 text-slate-900 text-xs font-semibold focus:bg-white focus:outline-none focus:border-red-600 transition-all tabular-nums"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    {lookupStatus === 'idle' && 'Type at least 7 digits to search existing records.'}
                    {lookupStatus === 'searching' && 'Searching patient database…'}
                    {lookupStatus === 'found' && `${phoneMatches.length} existing record(s) found.`}
                    {lookupStatus === 'none' && 'No existing record. This will be a new patient.'}
                    {lookupStatus === 'error' && (
                      <span className="text-red-600">Lookup failed. Check that the backend is running.</span>
                    )}
                  </p>
                </div>




                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Patient Full Legal Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder="e.g. Liam Anderson"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-3.5 py-3 text-slate-900 text-xs font-semibold focus:bg-white focus:outline-none focus:border-red-600 transition-all"
                    />
                  </div>
                </div>
              </div>




              {/* Row 1b: Email (optional, must be unique) */}
              <div>
                <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                  Email (Optional)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    placeholder="e.g. liam.anderson@example.com"
                    value={formData.email}
                    disabled={isReturningPatient}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-3.5 py-3 text-slate-900 text-xs font-semibold focus:bg-white focus:outline-none focus:border-red-600 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                  {isReturningPatient
                    ? 'Existing patient. The email on the account is kept and cannot be changed here.'
                    : 'Must be unique across all accounts. Leave blank to use the generated address.'}
                </p>
              </div>




              {/* Row 2: Date of birth, gender, blood group */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Date of Birth *
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="date"
                      required
                      max={todayIsoLocal()}
                      value={formData.dob}
                      onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-3 py-3 text-slate-900 text-xs font-semibold focus:bg-white focus:outline-none focus:border-red-600 transition-all tabular-nums"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    {dobAge !== null ? `Age: ${dobAge} years` : 'Age is calculated from date of birth.'}
                  </p>
                </div>




                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Biological Gender *
                  </label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-bold focus:bg-white focus:outline-none focus:border-red-600 transition-all cursor-pointer"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>




                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Blood Group
                  </label>
                  <select
                    value={formData.bloodGroup}
                    onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-bold focus:bg-white focus:outline-none focus:border-red-600 transition-all cursor-pointer tabular-nums"
                  >
                    <option value="O+">O Positive (O+)</option>
                    <option value="O-">O Negative (O-)</option>
                    <option value="A+">A Positive (A+)</option>
                    <option value="A-">A Negative (A-)</option>
                    <option value="B+">B Positive (B+)</option>
                    <option value="B-">B Negative (B-)</option>
                    <option value="AB+">AB Positive (AB+)</option>
                    <option value="AB-">AB Negative (AB-)</option>
                  </select>
                </div>
              </div>




              {/* Row 2b: Relative or partner (optional. Typed by reception, never auto-filled) */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <span className="text-slate-800 font-extrabold uppercase tracking-wider block">
                    Relative or Partner (Optional)
                  </span>
                  <p className="mt-1 text-[11px] font-semibold text-slate-500">
                    The doctor sees this at consultation. Leave blank to keep the details already on file.
                  </p>
                </div>




                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-slate-700 font-extrabold uppercase tracking-wider block mb-1.5 text-[10px]">
                      Name
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      placeholder="e.g. Anita Anderson"
                      value={formData.attendantName}
                      onChange={(e) => setFormData({ ...formData, attendantName: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-2xl px-3.5 py-3 text-slate-900 text-xs font-semibold focus:outline-none focus:border-red-600 transition-all"
                    />
                  </div>




                  <div>
                    <label className="text-slate-700 font-extrabold uppercase tracking-wider block mb-1.5 text-[10px]">
                      Relation
                    </label>
                    <select
                      value={formData.attendantRelation}
                      onChange={(e) => setFormData({ ...formData, attendantRelation: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-bold focus:outline-none focus:border-red-600 transition-all cursor-pointer"
                    >
                      <option value="">Select relation</option>
                      {ATTENDANT_RELATIONS.map((rel) => (
                        <option key={rel} value={rel}>
                          {rel}
                        </option>
                      ))}
                    </select>
                  </div>




                  <div>
                    <label className="text-slate-700 font-extrabold uppercase tracking-wider block mb-1.5 text-[10px]">
                      Phone
                    </label>
                    <input
                      type="tel"
                      maxLength={20}
                      placeholder="e.g. 5559021102"
                      value={formData.attendantPhone}
                      onChange={(e) => setFormData({ ...formData, attendantPhone: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-2xl px-3.5 py-3 text-slate-900 text-xs font-semibold focus:outline-none focus:border-red-600 transition-all tabular-nums"
                    />
                  </div>
                </div>
              </div>




              {/* Row 3: Attending doctor & fee */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Attending Physician & Room *
                  </label>
                  <select
                    value={formData.assignedDoctor}
                    onChange={(e) => {
                      const val = e.target.value;
                      const matched = dutyDoctors.find((d) => buildDoctorValue(d) === val);
                      setFormData({
                        ...formData,
                        assignedDoctor: val,
                        consultationFee: matched ? String(matched.fee) : '500'
                      });
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-bold focus:bg-white focus:outline-none focus:border-red-600 transition-all cursor-pointer"
                  >
                    {dutyDoctors.map((doc, i) => (
                      <option key={i} value={buildDoctorValue(doc)}>
                        {doc.name} • {doc.dept || doc.department} ({doc.room || doc.chamber}) - {formatRupees(doc.fee)}
                      </option>
                    ))}
                  </select>
                </div>




                <div>
                  <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                    Consultation Fee (₹ INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.consultationFee}
                    onChange={(e) => setFormData({ ...formData, consultationFee: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-bold focus:bg-white focus:outline-none focus:border-red-600 transition-all tabular-nums"
                  />
                </div>
              </div>




              {/* Row 4: Chief complaint */}
              <div>
                <label className="text-slate-800 font-extrabold uppercase tracking-wider block mb-1.5">
                  Chief Complaint / Reason for Visit
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Routine follow-up, mild chest tightness, lipid marker review..."
                  value={formData.chiefComplaint}
                  onChange={(e) => setFormData({ ...formData, chiefComplaint: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-slate-900 text-xs font-medium focus:bg-white focus:outline-none focus:border-red-600 transition-all"
                />
              </div>




              {/* Emergency toggle (off by default) */}
              <div className="p-4 rounded-2xl bg-red-50/70 border border-red-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                  <div>
                    <span className="font-extrabold text-slate-950 block text-xs">
                      Critical / Emergency Walk-In Case?
                    </span>
                    <span className="text-[11px] text-slate-600 font-medium">
                      Leave unticked for a normal walk-in. Ticking this sends the patient to the ER triage queue.
                    </span>
                  </div>
                </div>




                <input
                  type="checkbox"
                  checked={formData.isEmergency}
                  onChange={(e) => setFormData({ ...formData, isEmergency: e.target.checked })}
                  className="w-5 h-5 rounded border-red-300 text-red-600 focus:ring-red-500 accent-red-600 cursor-pointer"
                />
              </div>




              {/* Inline submit error (stays visible until the next attempt) */}
              {submitError && (
                <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                  {submitError}
                </div>
              )}




              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <UserCheck className="w-4 h-4 stroke-[2.5]" />
                  <span>{isSubmitting ? 'Registering In Database...' : 'Issue Official MRN & Print OPD Token'}</span>
                </button>
              </div>
            </form>
          </div>




          {/* Guide & roster (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-[#0c1a30] text-white p-6 rounded-3xl shadow-xl space-y-3.5 border border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold text-red-400 uppercase tracking-widest">
                <Zap className="w-4 h-4 text-red-400" />
                <span>Intake Governance Protocol</span>
              </div>
              <h3 className="text-sm font-extrabold text-white">
                Front Desk Intake Authority
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed font-medium">
                1. <strong>Zero Friction Registration:</strong> Patients do not self-register online; front desk intake issues the institutional MRN and sets up portal credentials automatically.
              </p>
              <p className="text-xs text-slate-300 leading-relaxed font-medium">
                2. <strong>Financial Accounting:</strong> OPD consultation fees automatically record an Income entry in the Hospital General Ledger.
              </p>
              <p className="text-xs text-slate-300 leading-relaxed font-medium">
                3. <strong>Emergency Escalation:</strong> Checking Emergency creates an ESI-1 triage ticket directly on the Doctor's active dashboard.
              </p>
            </div>




            <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                <span>Duty Doctors & Room Allocations</span>
                <span className="text-emerald-600 font-extrabold">Live</span>
              </div>
              <div className="space-y-2 pt-1">
                {dutyDoctors.map((doc, idx) => (
                  <div key={idx} className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{doc.name}</div>
                      <div className="text-[10px] text-slate-500 font-medium">{doc.dept || doc.department}</div>
                    </div>
                    <span className="px-2 py-0.5 bg-slate-200/70 rounded text-[10px] font-bold text-slate-700 tabular-nums">
                      {doc.room || doc.chamber}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}




      {/* VIEW 2: OPD LIVE TOKEN QUEUE */}
      {activeTab === 'opd_queue' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by Patient MRN, Token, Name, Phone, or Doctor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-medium focus:outline-none focus:border-red-600 transition-all"
              />
            </div>




            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowCompleted((v) => !v)}
                className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs flex items-center gap-2 hover:bg-slate-50 transition-all cursor-pointer"
              >
                {showCompleted ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span>{showCompleted ? 'Hide completed' : 'Show completed'}</span>
              </button>




              <button
                onClick={() => setActiveTab('register')}
                className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white font-bold text-xs flex items-center gap-2 hover:bg-slate-800 transition-all cursor-pointer shadow-xs"
              >
                <UserPlus className="w-4 h-4 text-red-400" />
                <span>New Patient Intake</span>
              </button>
            </div>
          </div>




          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase text-[10px] tracking-wider">
                    <th className="py-4 px-6">Token #</th>
                    <th className="py-4 px-6">Patient & MRN</th>
                    <th className="py-4 px-6">Attending Doctor</th>
                    <th className="py-4 px-6">Room Assigned</th>
                    <th className="py-4 px-6">Intake Time</th>
                    <th className="py-4 px-6">Priority</th>
                    <th className="py-4 px-6">Status</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {visibleQueue.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No OPD queue records found matching your query.
                      </td>
                    </tr>
                  ) : (
                    visibleQueue.map((item, idx) => {
                      const tokenStr = item.token || item.tokenNumber || `TK-${idx + 1}`;
                      const ptMrn = item.mrn || item.patientMrn || 'MRN-000000';
                      const ptName = item.name || item.patientName || 'Patient';
                      const docName = item.doctor || item.doctorName || 'Dr. Sarah Jenkins';
                      const status = String(item.status || 'WAITING').toUpperCase();
                      const closed = isClosedStatus(status);
                      const isDispatched = status.includes('DISPATCHED') || status.includes('EMERGENCY');




                      return (
                        <tr key={`${item.id || tokenStr}-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-4 px-6 font-extrabold text-sm text-red-600 tabular-nums">
                            {tokenStr}
                          </td>
                          <td className="py-4 px-6">
                            <div className="font-extrabold text-slate-900">{ptName}</div>
                            <div className="text-[11px] text-slate-500 font-bold tabular-nums">
                              {ptMrn} • {item.ageGender || 'Age N/A'}
                            </div>
                          </td>
                          <td className="py-4 px-6 font-bold text-slate-800">
                            {docName}
                          </td>
                          <td className="py-4 px-6">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700 tabular-nums">
                              {item.room || item.chamber || 'Room 302'}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-slate-500 font-semibold tabular-nums">
                            {item.time || '—'}
                          </td>
                          <td className="py-4 px-6">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-extrabold uppercase text-[10px] ${
                                isDispatched || String(item.priority || '').includes('Critical')
                                  ? 'bg-rose-100 text-rose-700'
                                  : String(item.priority || '').includes('Urgent')
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-50 text-blue-700'
                              }`}
                            >
                              {item.priority || 'Normal'}
                            </span>
                          </td>
                          <td className="py-4 px-6">
                            <span className={`font-extrabold text-xs ${statusTextClass(status)}`}>
                              {prettyStatus(status)}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!closed && status !== 'IN_CONSULTATION' && (
                                <button
                                  onClick={() => handleUpdateStatus(item, 'IN_CONSULTATION')}
                                  className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg text-[11px] transition cursor-pointer"
                                >
                                  Call In
                                </button>
                              )}
                              {!closed && (
                                <button
                                  onClick={() => handleUpdateStatus(item, 'COMPLETED')}
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg text-[11px] transition cursor-pointer"
                                >
                                  Complete
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setLastIssuedToken(item);
                                  setActiveTab('print_token');
                                }}
                                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                                title="Print Token Slip"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}




      {/* VIEW 3: PRINT TOKEN SLIP */}
      {activeTab === 'print_token' && lastIssuedToken && (
        <div className="bg-white rounded-[32px] p-8 max-w-lg mx-auto border border-slate-200/90 shadow-xl space-y-6 text-center animate-in fade-in duration-200">
          <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200/80 shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>




          <div>
            <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-widest block">
              Medicare Command • Official OPD Intake Slip
            </span>
            <div className="text-4xl font-black text-slate-950 mt-1 tracking-tight tabular-nums">
              {lastIssuedToken.token || lastIssuedToken.tokenNumber}
            </div>
            <div className="text-sm font-black text-red-600 mt-0.5 tabular-nums">
              {lastIssuedToken.mrn || lastIssuedToken.patientMrn}
            </div>
          </div>




          <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80 text-left text-xs space-y-2.5">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-bold">Patient Name:</span>
              <span className="font-black text-slate-950">{lastIssuedToken.name || lastIssuedToken.patientName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-bold">Attending Doctor:</span>
              <span className="font-black text-slate-900">{lastIssuedToken.doctor || lastIssuedToken.doctorName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-bold">Room Assigned:</span>
              <span className="font-extrabold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px] tabular-nums">
                {lastIssuedToken.room || lastIssuedToken.chamber}
              </span>
            </div>
            <div className="flex justify-between items-center border-t border-slate-200 pt-2.5">
              <span className="text-slate-500 font-bold">Consultation Fee:</span>
              <span className="font-black text-emerald-600 tabular-nums">{formatRupees(lastIssuedToken.fee)} (Paid)</span>
            </div>
          </div>




          {/* New patient: real credentials from the backend */}
          {lastIssuedToken.credentials && (
            <div className="bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-4 rounded-2xl text-left space-y-3 border border-blue-200/60 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                  <div className="w-6 h-6 rounded-lg bg-blue-100 flex items-center justify-center text-blue-700">
                    <KeyRound className="w-3.5 h-3.5" />
                  </div>
                  <span>Patient Portal Online Access</span>
                </div>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold px-2 py-0.5 rounded-full">
                  Auto-Provisioned
                </span>
              </div>




              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] text-slate-400 block font-extrabold uppercase tracking-wider">
                    Username
                  </span>
                  <div className="flex items-center justify-between font-bold text-slate-900 mt-1">
                    <span className="text-xs truncate">{lastIssuedToken.credentials.username}</span>
                    <button
                      type="button"
                      onClick={() => copyCredentials(lastIssuedToken.credentials.username, 'usr')}
                      className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-700 transition cursor-pointer"
                      title="Copy Username"
                    >
                      {copiedKey === 'usr' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>




                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] text-slate-400 block font-extrabold uppercase tracking-wider">
                    Password
                  </span>
                  <div className="flex items-center justify-between font-bold text-slate-900 mt-1">
                    <span className="text-xs truncate">{lastIssuedToken.credentials.password}</span>
                    <button
                      type="button"
                      onClick={() => copyCredentials(lastIssuedToken.credentials.password, 'pwd')}
                      className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-700 transition cursor-pointer"
                      title="Copy Password"
                    >
                      {copiedKey === 'pwd' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>




              <p className="text-[11px] text-slate-500 font-medium">
                *The patient can immediately sign in at the login screen using these verified credentials.
              </p>
            </div>
          )}




          {/* Returning patient: existing login, no new password */}
          {lastIssuedToken.isNewPatient === false && (
            <div className="bg-blue-50/60 p-4 rounded-2xl text-left border border-blue-200/60 text-xs space-y-1">
              <div className="font-black text-slate-900">Existing patient recognised</div>
              <p className="text-[11px] text-slate-600 font-medium">
                Portal account <strong>{lastIssuedToken.existingUsername || 'on file'}</strong> is unchanged.
                No new password was issued.
              </p>
            </div>
          )}




          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={() => window.print()}
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-red-600/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 stroke-[2.5]" />
              <span>Print Token Slip</span>
            </button>
            <button
              onClick={() => setActiveTab('register')}
              className="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs transition-all cursor-pointer border border-slate-200"
            >
              Next Intake
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
