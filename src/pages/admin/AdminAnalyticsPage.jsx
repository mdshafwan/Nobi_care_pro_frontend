import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, X, Receipt, Key, Activity, AlertTriangle, Stethoscope, Users, RefreshCw } from 'lucide-react';
import { Chart, registerables } from 'chart.js';
import apiClient, { adminUserService, queueService } from '../../services/api';




Chart.register(...registerables);




const DIRECTORY_ROLES = ['admin', 'doctor', 'receptionist', 'patient'];



const ROLE_LABELS = {
  admin: 'Hospital Administrator',
  doctor: 'Doctor',
  receptionist: 'Receptionist',
  patient: 'Patient',
};



const ROLE_BADGE_CLASSES = {
  admin: 'bg-purple-100 text-purple-700',
  doctor: 'bg-blue-100 text-blue-700',
  receptionist: 'bg-teal-100 text-teal-700',
  patient: 'bg-slate-100 text-slate-800',
};



const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'doctor', label: 'Clinical' },
  { key: 'receptionist', label: 'Front Desk' },
  { key: 'patient', label: 'Patients' },
  { key: 'admin', label: 'Admin' },
];



const EMERGENCY_STATUS = 'DISPATCHED TO ER';
const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-z0-9._-]{3,100}$/;
// Patients registered without an email get an internal placeholder address. Never show it.
const INTERNAL_EMAIL_SUFFIX = '@patient.nobipro.internal';
const GENDER_CHOICES = ['Male', 'Female', 'Other'];



const STAFF_ROLE_OPTIONS = [
  { value: 'admin', label: 'Hospital Administrator' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'receptionist', label: 'Receptionist' },
];



const PATIENT_ROLE_OPTIONS = [{ value: 'patient', label: 'Patient' }];



const INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold';
const LABEL_CLASS = 'font-bold text-slate-700 block mb-1';



const EMPTY_STAFF_FORM = {
  fullName: '',
  email: '',
  password: '',
  role: 'doctor',
  specialty: '',
  chamber: '',
};




// Services may return the data directly or wrapped in a response object.
function unwrap(res) {
  return res && res.data !== undefined ? res.data : res;
}




function errorMessage(err, fallback) {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}




function initialsOf(name) {
  const cleaned = String(name || '').replace(/^dr\.?\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((p) => p[0].toUpperCase()).join('') || '?';
}




function visibleEmail(value) {
  const v = String(value || '').trim();
  if (!v || v.toLowerCase().endsWith(INTERNAL_EMAIL_SUFFIX)) return '';
  return v;
}




function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}




// Today's date in the browser's local time, as YYYY-MM-DD (used as the date picker maximum)
function todayIsoLocal() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}




// Builds the Edit Details form from a directory row. Hidden fields (internal ID, allergies,
// blood group, on-duty flag, must-change flag) are never read here.
function buildEditForm(user) {
  return {
    fullName: user.fullName || '',
    email: visibleEmail(user.email),
    username: user.username || '',
    phone: user.phone || '',
    role: user.role || '',
    specialty: user.department || '',
    chamber: user.chamber || '',
    gender: user.gender || '',
    dob: user.dob || '',
    emergencyContact: user.emergencyContact || '',
    address: user.address || '',
    attendantName: user.attendantName || '',
    attendantRelation: user.attendantRelation || '',
    attendantPhone: user.attendantPhone || '',
  };
}




export default function AdminAnalyticsPage() {
  // Directory (from the database)
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState('');



  // Live numbers (null means not loaded; shown as a dash)
  const [activeQueueCount, setActiveQueueCount] = useState(null);
  const [emergencyCount, setEmergencyCount] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);
  const [statsError, setStatsError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);



  // Table controls
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyUserId, setBusyUserId] = useState(null);



  // Add Staff modal
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);
  const [staffFormError, setStaffFormError] = useState('');
  const [isSavingStaff, setIsSavingStaff] = useState(false);



  // Edit Details modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);



  // Edit Details: temporary password (separate save from Save Changes)
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState('');
  const [tempPasswordError, setTempPasswordError] = useState('');
  const [isSavingTempPassword, setIsSavingTempPassword] = useState(false);



  // Toast
  const [toast, setToast] = useState(null);



  // Bar chart
  const barChartRef = useRef(null);




  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };




  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const res = await adminUserService.getAccounts();
      const list = unwrap(res);
      setAccounts(Array.isArray(list) ? list.filter((a) => DIRECTORY_ROLES.includes(a.role)) : []);
      setAccountsError('');
    } catch (err) {
      setAccounts([]);
      setAccountsError('The user directory could not be loaded. Check the connection and try again.');
    } finally {
      setAccountsLoading(false);
    }
  }, []);




  const loadStats = useCallback(async () => {
    setIsRefreshing(true);
    const problems = [];



    try {
      const queueRes = await queueService.getActiveQueue();
      const rows = unwrap(queueRes);
      const queue = Array.isArray(rows) ? rows : [];
      setActiveQueueCount(queue.length);
      setEmergencyCount(
        queue.filter((q) => String(q.status || '').toUpperCase() === EMERGENCY_STATUS).length
      );
    } catch (err) {
      setActiveQueueCount(null);
      setEmergencyCount(null);
      problems.push('The active queue');
    }



    try {
      const aiRes = await apiClient.get('/api/ai/admin-summary');
      setAiSummary(unwrap(aiRes));
    } catch (err) {
      setAiSummary(null);
      problems.push('The symptom and OCR counts');
    }



    setStatsError(problems.length ? `${problems.join(' and ')} could not be loaded. Shown as —.` : '');
    setIsRefreshing(false);
  }, []);




  const refreshAll = () => {
    loadAccounts();
    loadStats();
  };




  useEffect(() => {
    loadAccounts();
    loadStats();
  }, [loadAccounts, loadStats]);




  // Bar chart: real monthly counts. Shown only when the backend reports data.
  useEffect(() => {
    const monthRows = aiSummary?.monthly ?? [];
    if (!aiSummary?.hasData || monthRows.length === 0 || !barChartRef.current) {
      return undefined;
    }



    const chart = new Chart(barChartRef.current.getContext('2d'), {
      type: 'bar',
      data: {
        labels: monthRows.map((m) => m.month),
        datasets: [
          {
            label: 'Symptom Checks',
            data: monthRows.map((m) => m.symptomChecks),
            backgroundColor: '#e11d48',
            borderRadius: 6,
          },
          {
            label: 'OCR Lab Reports',
            data: monthRows.map((m) => m.ocrReports),
            backgroundColor: '#0c1a30',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: {
              font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' },
              padding: 12,
              usePointStyle: true,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: 'Plus Jakarta Sans', size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: '#f1f5f9' },
            ticks: { precision: 0, font: { family: 'Plus Jakarta Sans', size: 11 } },
          },
        },
      },
    });



    return () => {
      chart.destroy();
    };
  }, [aiSummary]);




  // Derived values
  const directoryReady = !accountsLoading && !accountsError;
  const countText = (n) => (directoryReady ? n : '—');



  const roleCount = (role) => accounts.filter((a) => a.role === role).length;
  const doctorAccounts = accounts.filter((a) => a.role === 'doctor');
  const patientAccounts = accounts.filter((a) => a.role === 'patient');
  const activeDoctorCount = doctorAccounts.filter((a) => a.isActive).length;
  const activePatientCount = patientAccounts.filter((a) => a.isActive).length;



  const months = aiSummary?.monthly ?? [];
  const hasChartData = Boolean(aiSummary?.hasData) && months.length > 0;
  const latestMonth = months[months.length - 1];
  const thisMonthTotal = latestMonth ? latestMonth.symptomChecks + latestMonth.ocrReports : 0;
  const combinedTotal = aiSummary
    ? (aiSummary.symptomChecksTotal ?? 0) + (aiSummary.ocrReportsTotal ?? 0)
    : null;



  // Edit modal helpers (only used while the modal is open)
  const editIsPatient = editTarget?.role === 'patient';
  const editIsSelf = Boolean(editTarget?.isCurrentUser);
  const editLeavingDoctor = editTarget?.role === 'doctor' && editForm.role !== 'doctor';
  const genderChoices =
    editForm.gender && !GENDER_CHOICES.includes(editForm.gender)
      ? [editForm.gender, ...GENDER_CHOICES]
      : GENDER_CHOICES;



  const filteredAccounts = accounts.filter((u) => {
    if (activeFilter !== 'all' && u.role !== activeFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [u.fullName, u.email, u.staffOrMrnId, u.department].some((value) =>
      String(value || '').toLowerCase().includes(q)
    );
  });




  // Suspend / activate (saved to the database)
  const toggleAccountStatus = async (user) => {
    const nextActive = !user.isActive;
    setBusyUserId(user.id);
    try {
      const res = await adminUserService.setAccountStatus(user.id, nextActive);
      const body = unwrap(res);
      showToast(body?.message || `${user.fullName} is ${nextActive ? 'active' : 'suspended'}.`);
      await loadAccounts();
    } catch (err) {
      showToast(
        errorMessage(err, 'The account status could not be changed. Nothing was changed.'),
        'danger'
      );
    } finally {
      setBusyUserId(null);
    }
  };




  // Add Staff
  const openAddStaff = () => {
    setStaffForm(EMPTY_STAFF_FORM);
    setStaffFormError('');
    setIsAddStaffOpen(true);
  };



  const closeAddStaff = () => {
    setIsAddStaffOpen(false);
    setStaffFormError('');
  };



  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffFormError('');



    const f = staffForm;
    if (!f.fullName.trim() || !f.email.trim()) {
      setStaffFormError('Enter the full name and email.');
      return;
    }
    if (f.password.length < MIN_PASSWORD_LENGTH) {
      setStaffFormError(`The temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (f.role === 'doctor' && !f.specialty.trim()) {
      setStaffFormError('Enter the specialty for a doctor.');
      return;
    }



    const payload = {
      fullName: f.fullName.trim(),
      email: f.email.trim(),
      password: f.password,
      role: f.role,
    };
    if (f.specialty.trim()) payload.specialty = f.specialty.trim();
    if (f.role === 'doctor' && f.chamber.trim()) payload.chamber = f.chamber.trim();



    setIsSavingStaff(true);
    try {
      const res = await adminUserService.createStaffAccount(payload);
      const body = unwrap(res);
      setIsAddStaffOpen(false);
      setStaffForm(EMPTY_STAFF_FORM);
      showToast(body?.message || `${ROLE_LABELS[payload.role]} account created.`);
      await loadAccounts();
    } catch (err) {
      setStaffFormError(
        errorMessage(err, 'The account could not be saved. Nothing was changed. Please try again.')
      );
    } finally {
      setIsSavingStaff(false);
    }
  };




  // Edit Details
  const openEdit = (user) => {
    setEditTarget(user);
    setEditForm(buildEditForm(user));
    setEditError('');
    setShowTempPassword(false);
    setTempPassword('');
    setTempPasswordError('');
  };



  const closeEdit = () => {
    if (isSavingEdit || isSavingTempPassword) return;
    setEditTarget(null);
    setEditForm({});
    setEditError('');
    setShowTempPassword(false);
    setTempPassword('');
    setTempPasswordError('');
  };



  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError('');



    const f = editForm;
    const isPatient = editTarget.role === 'patient';
    const becomesDoctor = f.role === 'doctor';
    const name = f.fullName.trim();
    const email = f.email.trim();
    const username = f.username.trim().toLowerCase();
    const phone = f.phone.trim();
    const specialty = f.specialty.trim();
    const chamber = f.chamber.trim();



    if (!name) {
      setEditError('Enter the full name.');
      return;
    }
    if (!isPatient && !email) {
      setEditError('Enter the email.');
      return;
    }
    if (email && !EMAIL_PATTERN.test(email)) {
      setEditError('Enter a valid email address.');
      return;
    }
    if (!username) {
      setEditError('Enter the login username.');
      return;
    }
    // Checked only when the username was changed. Unchanged values are left to the server.
    if (username !== String(editTarget.username || '').toLowerCase() && !USERNAME_PATTERN.test(username)) {
      setEditError(
        'The username must be 3 to 100 characters: lowercase letters, numbers, dot, underscore or hyphen.'
      );
      return;
    }
    if (isPatient && !phone) {
      setEditError('Enter the phone number.');
      return;
    }
    if (becomesDoctor && !specialty) {
      setEditError('Enter the specialty for a doctor.');
      return;
    }



    const payload = { fullName: name, email, phone };
    if (username !== String(editTarget.username || '')) payload.username = username;
    if (!isPatient && f.role !== editTarget.role) payload.role = f.role;
    if (becomesDoctor) {
      payload.specialty = specialty;
      payload.chamber = chamber;
    }
    if (isPatient) {
      payload.gender = f.gender;
      payload.dob = f.dob;
      payload.emergencyContact = f.emergencyContact.trim();
      payload.address = f.address.trim();
      payload.attendantName = f.attendantName.trim();
      payload.attendantRelation = f.attendantRelation.trim();
      payload.attendantPhone = f.attendantPhone.trim();
    }



    setIsSavingEdit(true);
    try {
      const res = await adminUserService.updateAccountDetails(editTarget.id, payload);
      const body = unwrap(res);
      setEditTarget(null);
      setEditForm({});
      setShowTempPassword(false);
      setTempPassword('');
      setTempPasswordError('');
      showToast(body?.message || 'Details saved.');
      await loadAccounts();
    } catch (err) {
      setEditError(
        errorMessage(err, 'The details could not be saved. Nothing was changed. Please try again.')
      );
    } finally {
      setIsSavingEdit(false);
    }
  };




  // Temporary password (saved on its own; the Edit box stays open)
  const handleSetTempPassword = async () => {
    if (!editTarget) return;
    setTempPasswordError('');



    if (tempPassword.length < MIN_PASSWORD_LENGTH) {
      setTempPasswordError(`The temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }



    setIsSavingTempPassword(true);
    try {
      const res = await adminUserService.setAccountTemporaryPassword(editTarget.id, tempPassword);
      const body = unwrap(res);
      setTempPassword('');
      setShowTempPassword(false);
      showToast(body?.message || `Temporary password saved for ${editTarget.fullName}.`);
    } catch (err) {
      setTempPasswordError(
        errorMessage(err, 'The temporary password could not be saved. Nothing was changed.')
      );
    } finally {
      setIsSavingTempPassword(false);
    }
  };




  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-y-auto p-8 custom-scrollbar space-y-6 bg-[#FAFAF8] font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-bounce">
          <div
            className={`${
              toast.type === 'danger'
                ? 'bg-rose-600'
                : toast.type === 'info'
                ? 'bg-slate-900'
                : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2.5`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}




      {/* Title Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-rose-600 uppercase tracking-wider block mb-1">
            Hospital Operations & Telemetry Intelligence
          </span>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Hospital Analytics & User Provisioning
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Live counts from the database and the staff and patient account directory.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={refreshAll}
            disabled={isRefreshing}
            className="p-2.5 bg-white border border-slate-200/80 hover:bg-slate-50 text-slate-700 rounded-xl transition cursor-pointer shadow-sm flex items-center justify-center"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-rose-600' : ''}`} />
          </button>
          <Link
            to="/admin-ledger"
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Receipt className="w-4 h-4 text-emerald-400" />
            <span>Financial Ledger</span>
          </Link>
          <button
            onClick={openAddStaff}
            className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md shadow-rose-600/20 transition flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff</span>
          </button>
        </div>
      </div>




      {statsError && (
        <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-xs font-semibold text-rose-700">
          {statsError}
        </div>
      )}




      {/* Metric KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Clinical Staff</span>
            <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {countText(doctorAccounts.length)}
            </div>
            <span className="text-[11px] text-emerald-600 font-bold mt-1 block">
              {directoryReady
                ? `${activeDoctorCount} active doctor${activeDoctorCount === 1 ? '' : 's'}`
                : 'Doctor accounts'}
            </span>
          </div>
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center font-extrabold text-sm">
            <Stethoscope className="w-6 h-6" />
          </div>
        </div>




        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Registered Patients</span>
            <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {countText(patientAccounts.length)}
            </div>
            <span className="text-[11px] text-emerald-600 font-bold mt-1 block">
              {directoryReady ? `${activePatientCount} active accounts` : 'Patient accounts'}
            </span>
          </div>
          <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center font-extrabold text-sm">
            <Users className="w-6 h-6" />
          </div>
        </div>




        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Symptom & OCR Checks</span>
            <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {combinedTotal === null ? '—' : combinedTotal}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block tabular-nums">
              {aiSummary ? `${thisMonthTotal} this month` : 'Not loaded'}
            </span>
          </div>
          <div className="w-12 h-12 bg-purple-50 text-purple-600 rounded-2xl flex items-center justify-center font-extrabold text-sm">
            <Activity className="w-6 h-6" />
          </div>
        </div>




        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Emergency Escalations</span>
            <div className="text-3xl font-extrabold text-rose-600 mt-1 tabular-nums">
              {emergencyCount === null ? '—' : emergencyCount}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block tabular-nums">
              {activeQueueCount === null ? 'Queue not loaded' : `${activeQueueCount} in active queue`}
            </span>
          </div>
          <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center font-extrabold text-sm">
            <AlertTriangle className="w-6 h-6 text-amber-600" />
          </div>
        </div>
      </div>




      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">AI Usage by Month</h3>
              <p className="text-xs text-slate-400 font-medium">Symptom checks and OCR lab reports, last 6 months</p>
            </div>
            <span className="px-2.5 py-1 bg-slate-100 rounded-full text-[11px] font-bold text-slate-600">
              Last 6 months
            </span>
          </div>
          <div className="h-64 relative flex items-center justify-center">
            {hasChartData ? (
              <canvas ref={barChartRef}></canvas>
            ) : (
              <span className="text-xs text-slate-400 font-semibold">No data yet</span>
            )}
          </div>
        </div>




        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">AI Diagnostic Concordance</h3>
          <p className="text-xs text-slate-400 mb-4 font-medium">Clinician sign-off agreement vs differential adjustment</p>
          <div className="h-64 relative flex items-center justify-center">
            <span className="text-xs text-slate-400 font-semibold">No data yet</span>
          </div>
        </div>
      </div>




      {/* User Directory Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">User Directory</h3>
            <p className="text-xs text-slate-500 font-medium">Filter accounts, edit details, suspend or activate them, or add staff.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, ID, email..."
                className="pl-8 pr-3 py-1.5 bg-slate-100 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-1 focus:ring-rose-600 transition"
              />
            </div>



            <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
              {FILTERS.map((f) => {
                const count = f.key === 'all' ? accounts.length : roleCount(f.key);
                return (
                  <button
                    key={f.key}
                    onClick={() => setActiveFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      activeFilter === f.key
                        ? 'bg-white text-slate-900 shadow-sm font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label} ({countText(count)})
                  </button>
                );
              })}
            </div>
          </div>
        </div>




        {accountsError && (
          <div className="p-4 bg-rose-50 border-b border-rose-100 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-rose-700">{accountsError}</span>
            <button
              onClick={loadAccounts}
              className="px-3 py-1.5 bg-white border border-rose-200 text-rose-700 text-xs font-bold rounded-lg cursor-pointer"
            >
              Try again
            </button>
          </div>
        )}




        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs text-slate-700 border-collapse">
            <thead className="bg-slate-100/70 text-slate-900 font-bold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="p-4">Staff / Patient Identity</th>
                <th className="p-4">Institutional Role & Specialty</th>
                <th className="p-4">System ID</th>
                <th className="p-4">Account Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {accountsLoading && accounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 font-medium">
                    Loading directory...
                  </td>
                </tr>
              ) : accountsError ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 font-medium">
                    The directory is not available right now.
                  </td>
                </tr>
              ) : filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 font-medium">
                    No directory records match your search criteria.
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition">
                    <td className="p-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center text-[11px] font-extrabold ring-1 ring-slate-200">
                          {initialsOf(u.fullName)}
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900">{u.fullName}</div>
                          <div className="text-[11px] text-slate-400">{visibleEmail(u.email) || 'No email'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full font-extrabold text-[10px] uppercase tracking-wider ${
                          ROLE_BADGE_CLASSES[u.role] || 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {[u.department, u.chamber].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="p-4 font-bold text-slate-700 tabular-nums">{u.staffOrMrnId}</td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1.5 font-bold ${
                          u.isActive ? 'text-emerald-600' : 'text-rose-500'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${u.isActive ? 'bg-emerald-600' : 'bg-rose-500'}`}></span>
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => openEdit(u)}
                          disabled={busyUserId === u.id || isSavingEdit}
                          className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-lg transition text-[11px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => toggleAccountStatus(u)}
                          disabled={busyUserId === u.id || u.isCurrentUser}
                          title={u.isCurrentUser ? 'You cannot suspend your own account' : ''}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg transition text-[11px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {busyUserId === u.id ? 'Saving...' : u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>




      {/* Edit Details Modal */}
      {editTarget && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-7 shadow-2xl border border-slate-100 animate-in fade-in duration-200">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600">
                  {ROLE_LABELS[editTarget.role] || editTarget.role} · {editTarget.staffOrMrnId}
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">Edit Details</h3>
              </div>
              <button
                onClick={closeEdit}
                disabled={isSavingEdit || isSavingTempPassword}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>



            {/* Read-only information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 p-4 bg-slate-50 border border-slate-100 rounded-2xl text-xs">
              <div>
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {editIsPatient ? 'Patient MRN' : 'System ID'}
                </span>
                <span className="font-bold text-slate-800 tabular-nums">{editTarget.staffOrMrnId}</span>
              </div>
              <div>
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Created</span>
                <span className="font-bold text-slate-800">{formatDate(editTarget.createdAt)}</span>
              </div>
            </div>



            <form onSubmit={handleSaveEdit} noValidate className="space-y-4 text-xs">
              {/* Account */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className={LABEL_CLASS}>Full Name</label>
                  <input
                    type="text"
                    maxLength={150}
                    value={editForm.fullName || ''}
                    onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLASS}>
                    {editIsPatient ? 'Email (optional)' : 'Email (login)'}
                  </label>
                  <input
                    type="email"
                    maxLength={150}
                    value={editForm.email || ''}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    placeholder={editIsPatient ? 'Leave blank if none' : 'e.g., thorne@nobicare.org'}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLASS}>Login Username</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={editForm.username || ''}
                    onChange={(e) => setEditForm({ ...editForm, username: e.target.value.toLowerCase() })}
                    placeholder="e.g., thorne.aris"
                    className={INPUT_CLASS}
                  />
                  <p className="text-[10px] text-slate-400 font-medium mt-1">
                    3 to 100 characters: lowercase letters, numbers, dot, underscore or hyphen.
                  </p>
                </div>

                <div>
                  <label className={LABEL_CLASS}>
                    Phone{editIsPatient ? ' (required)' : ' (optional)'}
                  </label>
                  <input
                    type="tel"
                    maxLength={50}
                    value={editForm.phone || ''}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLASS}>Role</label>
                  <select
                    value={editForm.role || ''}
                    disabled={editIsPatient || editIsSelf}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                    className={`${INPUT_CLASS} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    {(editIsPatient ? PATIENT_ROLE_OPTIONS : STAFF_ROLE_OPTIONS).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {editIsPatient && (
                    <p className="text-[10px] text-slate-400 font-medium mt-1">Patient accounts keep the patient role.</p>
                  )}
                  {editIsSelf && !editIsPatient && (
                    <p className="text-[10px] text-slate-400 font-medium mt-1">You cannot change your own role.</p>
                  )}
                </div>
              </div>

              {editLeavingDoctor && (
                <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl text-[11px] font-semibold text-amber-800">
                  Changing a doctor to another role clears the specialty, chamber and OPD fee.
                </div>
              )}

              {/* Doctor */}
              {!editIsPatient && editForm.role === 'doctor' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLASS}>Specialty / Department (required)</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={editForm.specialty || ''}
                      onChange={(e) => setEditForm({ ...editForm, specialty: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chamber</label>
                    <input
                      type="text"
                      maxLength={50}
                      value={editForm.chamber || ''}
                      onChange={(e) => setEditForm({ ...editForm, chamber: e.target.value })}
                      placeholder="e.g., Room 302"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}

              {/* Patient */}
              {editIsPatient && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLASS}>Gender</label>
                    <select
                      value={editForm.gender || ''}
                      onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                      className={`${INPUT_CLASS} cursor-pointer`}
                    >
                      <option value="">Not set</option>
                      {genderChoices.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Date of Birth</label>
                    <input
                      type="date"
                      max={todayIsoLocal()}
                      value={editForm.dob || ''}
                      onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLASS}>Emergency Contact</label>
                    <input
                      type="text"
                      maxLength={150}
                      value={editForm.emergencyContact || ''}
                      onChange={(e) => setEditForm({ ...editForm, emergencyContact: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLASS}>Address</label>
                    <textarea
                      rows={2}
                      maxLength={255}
                      value={editForm.address || ''}
                      onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                      className={`${INPUT_CLASS} resize-none`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Attendant Name</label>
                    <input
                      type="text"
                      value={editForm.attendantName || ''}
                      onChange={(e) => setEditForm({ ...editForm, attendantName: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Attendant Relation</label>
                    <input
                      type="text"
                      maxLength={50}
                      value={editForm.attendantRelation || ''}
                      onChange={(e) => setEditForm({ ...editForm, attendantRelation: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Attendant Phone</label>
                    <input
                      type="tel"
                      value={editForm.attendantPhone || ''}
                      onChange={(e) => setEditForm({ ...editForm, attendantPhone: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}

              <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl text-[11px] text-slate-500 font-medium">
                The OPD fee is set on System Masters. The password is changed only with the temporary password below.
              </div>

              {editError && (
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-[11px] font-semibold text-rose-700">
                  {editError}
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeEdit}
                  disabled={isSavingEdit}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-md shadow-rose-600/20 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>

            {/* Temporary password (separate save, outside the main form) */}
            <div className="mt-5 pt-5 border-t border-slate-100 text-xs">
              <span className="block font-bold text-slate-700 mb-2">Login Password</span>

              {!showTempPassword ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowTempPassword(true);
                    setTempPasswordError('');
                  }}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold transition cursor-pointer"
                >
                  Set temporary password
                </button>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className={LABEL_CLASS}>Temporary password (minimum {MIN_PASSWORD_LENGTH} characters)</label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <p className="text-[11px] text-slate-500 font-medium">
                    Only the hash is saved. Nobody can read this password back. The user will be asked to change it at
                    next login. That forced change is coming in a later round.
                  </p>

                  {tempPasswordError && (
                    <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-[11px] font-semibold text-rose-700">
                      {tempPasswordError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTempPassword(false);
                        setTempPassword('');
                        setTempPasswordError('');
                      }}
                      disabled={isSavingTempPassword}
                      className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition cursor-pointer disabled:opacity-50"
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={handleSetTempPassword}
                      disabled={isSavingTempPassword}
                      className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isSavingTempPassword ? 'Saving...' : 'Save temporary password'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}




      {/* Add Staff Modal */}
      {isAddStaffOpen && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-7 shadow-2xl border border-slate-100 animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600">
                  Institutional Directory
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">Add Staff Account</h3>
                <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                  Creates admin, doctor and receptionist accounts. Patients are registered by reception at intake.
                </p>
              </div>
              <button
                onClick={closeAddStaff}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>



            <form onSubmit={handleCreateStaff} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={staffForm.fullName}
                  onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                  placeholder="e.g., Dr. Aris Thorne or Maria Chen"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold"
                />
              </div>



              <div>
                <label className="font-bold text-slate-700 block mb-1">Email (login)</label>
                <input
                  type="email"
                  required
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  placeholder="e.g., thorne@nobicare.org"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold"
                />
              </div>



              <div>
                <label className="font-bold text-slate-700 block mb-1">Temporary Password</label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    value={staffForm.password}
                    onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                    placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold"
                  />
                  <Key className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>



              <div>
                <label className="font-bold text-slate-700 block mb-1">Institutional Role</label>
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold focus:outline-none focus:border-rose-600 transition cursor-pointer"
                >
                  <option value="doctor">Doctor</option>
                  <option value="receptionist">Receptionist</option>
                  <option value="admin">Hospital Administrator</option>
                </select>
              </div>



              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Specialty / Department{staffForm.role === 'doctor' ? ' (required)' : ''}
                </label>
                <input
                  type="text"
                  value={staffForm.specialty}
                  onChange={(e) => setStaffForm({ ...staffForm, specialty: e.target.value })}
                  placeholder="e.g., Cardiology, OPD Desk 1, Operations..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold"
                />
              </div>



              {staffForm.role === 'doctor' && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Chamber</label>
                  <input
                    type="text"
                    value={staffForm.chamber}
                    onChange={(e) => setStaffForm({ ...staffForm, chamber: e.target.value })}
                    placeholder="e.g., Room 302"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-600 transition font-semibold"
                  />
                </div>
              )}



              <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl text-[11px] text-slate-500 font-medium">
                A doctor's OPD fee is set on System Masters, Financial Master. A doctor with no fee cannot be booked at intake until one is set.
              </div>



              {staffFormError && (
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-[11px] font-semibold text-rose-700">
                  {staffFormError}
                </div>
              )}



              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeAddStaff}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingStaff}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-md shadow-rose-600/20 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSavingStaff ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
