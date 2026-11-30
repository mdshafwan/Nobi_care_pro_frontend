import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Stethoscope,
  Search,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Send,
  FileText,
  HeartPulse,
  Pill,
  Syringe,
  FlaskConical,
  History,
  Copy,
  Calendar,
  UserCheck,
  RefreshCw,
  Building2,
  Bed,
  Receipt
} from 'lucide-react';
import { clinicalService, queueService, opsService, mastersService } from '../../services/api';
import AdmitToWardPanel from '../../components/doctor/AdmitToWardPanel';

const OPD_QUEUE_KEY = 'hospital_opd_queue';
const PRESCRIPTIONS_KEY = 'hospital_prescriptions';
const AUDIT_LOG_KEY = 'hospital_audit_log';
const ACTIVE_USER_KEY = 'hospital_active_user';

const FREQUENCY_OPTIONS = [
  'Once Daily (OD)',
  'Twice Daily (BD)',
  'Thrice Daily (TDS)',
  'Every 8 Hours',
  'As Needed (PRN)',
  'Single Dose (STAT)'
];

const INJECTION_ROUTES = ['IV', 'IM', 'SC'];

// Fixed test checklist. Ticked tests are saved as ORDERED lab reports.
const TEST_GROUPS = [
  {
    group: 'Urine',
    tests: ['Urine Routine & Microscopy (R/M)', 'Urine Culture & Sensitivity (C/S)']
  },
  {
    group: 'Blood',
    tests: [
      'Complete Blood Count (CBC)',
      'HbA1c',
      'Fasting Blood Sugar',
      'Lipid Profile',
      'Kidney Function (Creatinine, Urea)',
      'Liver Function Test (LFT)',
      'Thyroid Profile (TSH)',
      'Dengue NS1 Antigen'
    ]
  },
  {
    group: 'Imaging & Cardiac',
    tests: ['Chest X-ray', 'Abdominal Ultrasound', 'ECG']
  }
];

const EMPTY_HISTORY = { mrn: null, loading: false, count: 0, latest: null, error: false };

const EMPTY_ADMISSION = {
  mrn: null,
  loading: false,
  isAdmitted: false,
  admissionId: '',
  bed: '',
  error: ''
};

const EMPTY_ADMISSION_HISTORY = { mrn: null, loading: false, items: [], error: '' };

const EMPTY_BILL = { admissionId: null, loading: false, data: null, error: '' };

const MAX_DIAGNOSES = 2;

const rupees = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const newItemRow = (kind = 'MEDICINE') => ({
  id: `${kind.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  drugName: '',
  dosage: '',
  route: '',
  frequency: 'Once Daily (OD)',
  duration: '5 Days',
  instructions: kind === 'INJECTION' ? 'As directed' : 'After meals'
});

const makeEmptyExternal = () => ({
  hospital: '',
  visitDate: '',
  doctorName: '',
  diagnosis: '',
  notes: '',
  medicines: [newItemRow('MEDICINE')]
});

// Turns an axios error into a readable message for the form
const getErrorMessage = (err) => {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = (d.loc || []).slice(1).join('.') || 'field';
        return `${field}: ${d.msg}`;
      })
      .join('; ');
  }
  if (typeof detail === 'string') return detail;
  if (err?.code === 'ECONNABORTED') return 'The request timed out. Check that the backend is running.';
  if (!err?.response) return 'Cannot reach the backend. Check that uvicorn is running.';
  return err?.message || 'Unknown error.';
};

// "5 Days" -> 5, "30 Days" -> 30, anything without a number -> 7
const parseDurationDays = (text) => {
  const match = String(text || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 7;
};

// "DISPATCHED TO ER" -> "Dispatched to ER", "IN_CONSULTATION" -> "In consultation"
const formatStatus = (status) => {
  const text = String(status || '').replace(/_/g, ' ').trim().toLowerCase();
  if (!text) return 'Unknown';
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/\ber\b/, 'ER');
};

const statusBadgeClass = (status) => {
  const s = String(status || '').toUpperCase();
  if (s === 'IN_CONSULTATION') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (s === 'COMPLETED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'WAITING') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-sky-50 text-sky-800 border-sky-200';
};

// Emergency tokens come from walk-in intake with the emergency box ticked (status DISPATCHED TO ER)
const isEmergencyToken = (p) => {
  const status = String(p?.status || '').toUpperCase();
  const priority = String(p?.priority || '').toUpperCase();
  return status === 'DISPATCHED TO ER' || priority.includes('EMERGENCY');
};

const formatDate = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Backend encounter prescriptions are dicts (name, dosage, duration_days, item_type, route...)
// or, in older rows, plain strings.
const normalizePrescription = (px, index = 0) => {
  if (typeof px === 'string') {
    return {
      key: `rx-${index}`,
      name: px,
      dosage: '',
      frequency: '',
      duration: '',
      instructions: '',
      itemType: 'MEDICINE',
      route: ''
    };
  }
  const days = px.duration_days ?? px.durationDays;
  return {
    key: px.id || `rx-${index}`,
    name: px.name || px.medication_name || px.medicationName || px.drugName || 'Unnamed medicine',
    dosage: px.dosage || '',
    frequency: px.frequency || '',
    duration: px.duration || (days ? `${days} Days` : ''),
    instructions: px.instructions || '',
    itemType: String(px.item_type || px.itemType || 'MEDICINE').toUpperCase(),
    route: px.route || ''
  };
};

// Backend returns camelCase: doctorName, visitSource, facility, primaryDiagnosis, clinicalRemarks, prescriptions
const normalizeEncounter = (entry) => ({
  id: entry.id,
  doctorName: entry.doctorName || entry.lastDoctorName || 'Unknown clinician',
  specialty: entry.specialty || '',
  visitDate: entry.visitDate || '',
  visitSource: String(entry.visitSource || 'HOSPITAL').toUpperCase(),
  facility: entry.facility || '',
  primaryDiagnosis: entry.primaryDiagnosis || 'Not recorded',
  clinicalRemarks: entry.clinicalRemarks || '',
  prescriptions: (entry.prescriptions || []).map(normalizePrescription)
});

// Disease master entry from /api/masters/diseases (precautions are not used on this page yet)
const normalizeDisease = (d) => ({
  id: d.id,
  label: d.displayName || d.originalName || 'Unnamed disease',
  code: String(d.icd10Code || '').trim()
});

// Admission orders (backend OrderInput forbids unknown fields, so only known keys are sent)
const toAdmissionOrder = (row, type) => {
  const order = {
    order_type: type,
    item_name: row.drugName.trim(),
    duration_days: parseDurationDays(row.duration)
  };
  const dose = row.dosage.trim();
  if (dose) order.dose = dose;
  if (type === 'INJECTION' && row.route) order.route = row.route;
  if (row.frequency) order.frequency = row.frequency;
  const instructions = row.instructions.trim();
  if (instructions) order.instructions = instructions;
  return order;
};

// Admission history from the backend (doctor only)
const normalizeAdmissionOrder = (o, index = 0) => ({
  id: o.id || o.orderId || `order-${index}`,
  orderType: String(o.orderType || o.order_type || '').toUpperCase(),
  itemName: o.itemName || o.item_name || 'Unnamed item',
  dose: o.dose || '',
  route: o.route || '',
  frequency: o.frequency || '',
  total: Number(o.total ?? 0),
  status: String(o.status || 'ACTIVE').toUpperCase()
});

const normalizeAdmission = (a, index = 0) => ({
  id: a.id || a.admissionId || `adm-${index}`,
  bed: a.bedNumber || a.bed || '',
  ward: a.ward || a.wardName || '',
  diagnosis: a.diagnosis || a.primaryDiagnosis || 'Not recorded',
  admittedAt: a.admittedAt || '',
  dischargedAt: a.dischargedAt || '',
  isActive: a.isActive === true,
  orders: (Array.isArray(a.orders) ? a.orders : []).map(normalizeAdmissionOrder)
});

// Converts one form row into the backend prescription shape (OPD consultation)
const toPayloadItem = (row, kind) => ({
  name: row.drugName.trim(),
  medication_name: row.drugName.trim(),
  dosage: row.dosage.trim() || (kind === 'INJECTION' ? 'As directed' : ''),
  frequency: row.frequency || 'Once Daily (OD)',
  instructions: row.instructions.trim() || (kind === 'INJECTION' ? 'As directed' : 'As prescribed'),
  duration_days: parseDurationDays(row.duration),
  item_type: kind,
  route: kind === 'INJECTION' ? row.route : null
});

const updateRow = (setter, id, field, value) =>
  setter((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));

const removeRow = (setter, id) => setter((prev) => prev.filter((r) => r.id !== id));

// One medicine or injection row (same layout for both, injections get a route picker)
function ItemRow({ row, kind, onChange, onRemove }) {
  const isInjection = kind === 'INJECTION';
  return (
    <div className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
      <div className={isInjection ? 'sm:col-span-3' : 'sm:col-span-4'}>
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
          {isInjection ? 'Injection Name' : 'Drug Name & Generic Formula'}
        </label>
        <input
          type="text"
          placeholder={isInjection ? 'e.g. Ceftriaxone' : 'e.g. Amlodipine 5mg / Paracetamol'}
          value={row.drugName}
          onChange={(e) => onChange('drugName', e.target.value)}
          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
          {isInjection ? 'Dose' : 'Strength / Dosage'}
        </label>
        <input
          type="text"
          placeholder={isInjection ? 'e.g. 1 g' : 'e.g. 5mg / 1 Tab'}
          value={row.dosage}
          onChange={(e) => onChange('dosage', e.target.value)}
          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
        />
      </div>
      {isInjection && (
        <div className="sm:col-span-2">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            Route
          </label>
          <select
            value={row.route}
            onChange={(e) => onChange('route', e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
          >
            <option value="">Select route</option>
            {INJECTION_ROUTES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
      )}
      <div className={isInjection ? 'sm:col-span-2' : 'sm:col-span-3'}>
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
          Frequency
        </label>
        <select
          value={row.frequency}
          onChange={(e) => onChange('frequency', e.target.value)}
          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
        >
          {FREQUENCY_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
          Duration
        </label>
        <input
          type="text"
          placeholder="e.g. 30 Days"
          value={row.duration}
          onChange={(e) => onChange('duration', e.target.value)}
          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
        />
      </div>
      <div className="sm:col-span-1 flex justify-end">
        <button
          type="button"
          onClick={onRemove}
          className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
          title="Remove"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export default function DoctorConsultationPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [opdQueue, setOpdQueue] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  // Patient-scoped records from the backend
  const [patientHistory, setPatientHistory] = useState(EMPTY_HISTORY);
  const [admission, setAdmission] = useState(EMPTY_ADMISSION);
  const [admissionHistory, setAdmissionHistory] = useState(EMPTY_ADMISSION_HISTORY);
  const [bill, setBill] = useState(EMPTY_BILL);
  const [historyVersion, setHistoryVersion] = useState(0);

  const [showAdmitPanel, setShowAdmitPanel] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);
  const [successMessage, setSuccessMessage] = useState('');

  // Consultation form
  const [subjectiveNotes, setSubjectiveNotes] = useState('');
  const [objectiveFindings, setObjectiveFindings] = useState('');
  const [assessmentNotes, setAssessmentNotes] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [selectedDiagnoses, setSelectedDiagnoses] = useState([]);
  const [diagnosisQuery, setDiagnosisQuery] = useState('');
  const [diseaseResults, setDiseaseResults] = useState([]);
  const [diseaseSearching, setDiseaseSearching] = useState(false);
  const [diseaseSearchError, setDiseaseSearchError] = useState('');
  const [diagnosisMessage, setDiagnosisMessage] = useState('');
  const [medicines, setMedicines] = useState([newItemRow('MEDICINE')]);
  const [injections, setInjections] = useState([]);
  const [selectedTests, setSelectedTests] = useState([]);
  const [isFirstVisit, setIsFirstVisit] = useState(false);

  // Previous outside-hospital record form
  const [externalOpen, setExternalOpen] = useState(false);
  const [external, setExternal] = useState(makeEmptyExternal);
  const [externalSaving, setExternalSaving] = useState(false);
  const [externalError, setExternalError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Queue with emergency tokens first (stable sort keeps the existing order within each group)
  const sortedQueue = useMemo(
    () => [...opdQueue].sort((a, b) => Number(isEmergencyToken(b)) - Number(isEmergencyToken(a))),
    [opdQueue]
  );

  // Derived patient state (always read from the live queue)
  const selectedPatient = useMemo(
    () => opdQueue.find((p) => p.id === selectedId) || null,
    [opdQueue, selectedId]
  );
  const selectedMrn = String(selectedPatient?.mrn || selectedPatient?.patient_mrn || '');
  const selectedName = selectedPatient?.patientName || selectedPatient?.patient_name || 'Patient';
  const isCompleted = String(selectedPatient?.status || '').toUpperCase() === 'COMPLETED';
  const selectedIsEmergency = isEmergencyToken(selectedPatient);

  // Clinician identity: the backend identifies the doctor from the login token, these are display only
  const clinicianId = useMemo(() => {
    return currentUser?.staffId || currentUser?.staffOrMrnId || 'DOC-482910';
  }, [currentUser]);

  const displayName = useMemo(() => {
    return currentUser?.fullName || currentUser?.name || 'Dr. Sarah Jenkins';
  }, [currentUser]);

  const flashSuccess = (message) => {
    setSuccessMessage(message);
    setTimeout(() => setSuccessMessage(''), 4000);
  };

  // Clears the consultation form and the admit/outside panels
  const resetConsultationForm = useCallback(() => {
    setSubjectiveNotes('');
    setObjectiveFindings('');
    setAssessmentNotes('');
    setPlanNotes('');
    setSelectedDiagnoses([]);
    setDiagnosisQuery('');
    setDiagnosisMessage('');
    setMedicines([newItemRow('MEDICINE')]);
    setInjections([]);
    setSelectedTests([]);
    setIsFirstVisit(false);
    setSaveError('');
    setExternalOpen(false);
    setExternal(makeEmptyExternal());
    setExternalError('');
    setShowAdmitPanel(false);
  }, []);

  // Logged-in doctor from storage (once)
  useEffect(() => {
    try {
      const storedUser = localStorage.getItem(ACTIVE_USER_KEY);
      if (storedUser) setCurrentUser(JSON.parse(storedUser));
    } catch (e) {
      console.error('Could not read the logged-in doctor from storage', e);
    }
  }, []);

  // Load the live queue from the backend. Storage is only a fallback when the backend is unreachable.
  const loadQueue = useCallback(async () => {
    try {
      const liveQueue = await queueService.getActiveQueue();
      if (Array.isArray(liveQueue)) {
        setOpdQueue(liveQueue);
        localStorage.setItem(OPD_QUEUE_KEY, JSON.stringify(liveQueue));
        setBackendOnline(true);
      }
    } catch (apiErr) {
      setBackendOnline(false);
      console.warn('[DoctorConsultationPage] Queue sync failed, using last saved queue:', apiErr?.message);
      try {
        const stored = JSON.parse(localStorage.getItem(OPD_QUEUE_KEY) || '[]');
        if (Array.isArray(stored)) setOpdQueue(stored);
      } catch (e) {
        console.error('Stored queue is unreadable', e);
      }
    }
  }, []);

  useEffect(() => {
    loadQueue();
    const interval = setInterval(loadQueue, 3500);
    window.addEventListener('storage', loadQueue);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', loadQueue);
    };
  }, [loadQueue]);

  // Keep a valid patient selected: if the selected token left the active queue, pick the next open one.
  // Emergency tokens are picked first.
  useEffect(() => {
    const stillInQueue = opdQueue.some((p) => p.id === selectedId);
    if (stillInQueue) return;
    const next =
      sortedQueue.find((p) => isEmergencyToken(p)) ||
      sortedQueue.find((p) => p.status === 'IN_CONSULTATION') ||
      sortedQueue.find((p) => p.status === 'WAITING') ||
      sortedQueue[0] ||
      null;
    setSelectedId(next ? next.id : null);
  }, [opdQueue, sortedQueue, selectedId]);

  // Switching patients clears the form so notes never carry over to the wrong patient.
  useEffect(() => {
    resetConsultationForm();
  }, [selectedId, resetConsultationForm]);

  // Disease search (backend disease master). Debounced 300 ms. Only runs while the doctor is typing.
  useEffect(() => {
    const q = diagnosisQuery.trim();
    if (!q) {
      setDiseaseResults([]);
      setDiseaseSearchError('');
      setDiseaseSearching(false);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setDiseaseSearching(true);
      try {
        const data = await mastersService.getDiseases(q);
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setDiseaseResults(list.map(normalizeDisease));
        setDiseaseSearchError('');
      } catch (err) {
        if (!active) return;
        setDiseaseResults([]);
        setDiseaseSearchError(`Could not load the disease list. ${getErrorMessage(err)}`);
      } finally {
        if (active) setDiseaseSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [diagnosisQuery]);

  // Encounter history (backend, selected patient only)
  useEffect(() => {
    if (!selectedMrn) {
      setPatientHistory(EMPTY_HISTORY);
      return undefined;
    }
    let active = true;
    setPatientHistory({ ...EMPTY_HISTORY, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await clinicalService.getPatientEncounters(selectedMrn);
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setPatientHistory({
          mrn: selectedMrn,
          loading: false,
          count: list.length,
          latest: list.length > 0 ? normalizeEncounter(list[0]) : null,
          error: false
        });
      } catch (err) {
        if (!active) return;
        console.warn('[DoctorConsultationPage] History load failed:', err?.message);
        setPatientHistory({ ...EMPTY_HISTORY, mrn: selectedMrn, error: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Current admission status (backend, selected patient only)
  useEffect(() => {
    if (!selectedMrn) {
      setAdmission(EMPTY_ADMISSION);
      return undefined;
    }
    let active = true;
    setAdmission({ ...EMPTY_ADMISSION, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await opsService.getPatientAdmission(selectedMrn);
        if (!active) return;
        const admitted = data?.isAdmitted === true;
        setAdmission({
          mrn: selectedMrn,
          loading: false,
          isAdmitted: admitted,
          admissionId: admitted ? String(data?.admissionId || '') : '',
          bed: admitted ? String(data?.bed || '') : '',
          error: ''
        });
      } catch (err) {
        if (!active) return;
        console.warn('[DoctorConsultationPage] Admission status failed:', err?.message);
        setAdmission({
          ...EMPTY_ADMISSION,
          mrn: selectedMrn,
          error: `Could not check admission status. ${getErrorMessage(err)}`
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Past admissions with their orders (backend, doctor only)
  useEffect(() => {
    if (!selectedMrn) {
      setAdmissionHistory(EMPTY_ADMISSION_HISTORY);
      return undefined;
    }
    let active = true;
    setAdmissionHistory({ ...EMPTY_ADMISSION_HISTORY, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await opsService.getAdmissionHistory(selectedMrn);
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setAdmissionHistory({
          mrn: selectedMrn,
          loading: false,
          items: list.map(normalizeAdmission),
          error: ''
        });
      } catch (err) {
        if (!active) return;
        console.warn('[DoctorConsultationPage] Admission history failed:', err?.message);
        setAdmissionHistory({
          ...EMPTY_ADMISSION_HISTORY,
          mrn: selectedMrn,
          error: getErrorMessage(err)
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Bill for the current admission (backend). Only runs while the patient is admitted.
  const billAdmissionId =
    admission.mrn === selectedMrn && admission.isAdmitted ? admission.admissionId : '';

  useEffect(() => {
    if (!billAdmissionId) {
      setBill(EMPTY_BILL);
      return undefined;
    }
    let active = true;
    setBill({ ...EMPTY_BILL, admissionId: billAdmissionId, loading: true });
    (async () => {
      try {
        const data = await opsService.getAdmissionBill(billAdmissionId);
        if (!active) return;
        setBill({ admissionId: billAdmissionId, loading: false, data, error: '' });
      } catch (err) {
        if (!active) return;
        setBill({ ...EMPTY_BILL, admissionId: billAdmissionId, error: getErrorMessage(err) });
      }
    })();
    return () => {
      active = false;
    };
  }, [billAdmissionId, historyVersion]);

  // Only show data that belongs to the currently selected patient
  const historyView =
    patientHistory.mrn === selectedMrn ? patientHistory : { ...EMPTY_HISTORY, loading: true };
  const admissionView =
    admission.mrn === selectedMrn ? admission : { ...EMPTY_ADMISSION, loading: true };
  const admissionHistoryView =
    admissionHistory.mrn === selectedMrn
      ? admissionHistory
      : { ...EMPTY_ADMISSION_HISTORY, loading: true };
  const billView = billAdmissionId && bill.admissionId === billAdmissionId ? bill : EMPTY_BILL;

  const hasPriorRecord = historyView.count > 0;

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadQueue();
    setHistoryVersion((v) => v + 1);
    setTimeout(() => setIsRefreshing(false), 450);
  };

  // Opens the admit popup only when the form can be sent as an admission
  const openAdmitPanel = () => {
    const badInjection = injections.find((r) => r.drugName.trim() && !r.route);
    if (badInjection) {
      setSaveError(`Choose a route (IV, IM or SC) for "${badInjection.drugName.trim()}" before admitting.`);
      return;
    }
    setSaveError('');
    setShowAdmitPanel(true);
  };

  const primaryDiagnosis = selectedDiagnoses[0] || null;
  const secondaryDiagnosis = selectedDiagnoses[1] || null;

  // Passed to AdmitToWardPanel: the consultation text and orders already on this page
  const admitInitial = {
    diagnosisLabel: primaryDiagnosis ? `${primaryDiagnosis.label} (ICD-10 ${primaryDiagnosis.code})` : '',
    primaryDiagnosis: primaryDiagnosis ? primaryDiagnosis.label : '',
    secondaryDiagnosis: secondaryDiagnosis ? secondaryDiagnosis.label : '',
    subjective: subjectiveNotes,
    objective: objectiveFindings,
    assessment: assessmentNotes,
    plan: planNotes,
    tests: selectedTests,
    orders: [
      ...medicines.filter((r) => r.drugName.trim()).map((r) => toAdmissionOrder(r, 'MEDICINE')),
      ...injections.filter((r) => r.drugName.trim()).map((r) => toAdmissionOrder(r, 'INJECTION'))
    ]
  };

  // Called by AdmitToWardPanel only after the backend confirmed the admission.
  // The backend has already saved the consultation and closed the token in the same request.
  const handleAdmitted = (info) => {
    const tokenNumber =
      info?.token?.tokenNumber || selectedPatient?.tokenNumber || selectedPatient?.token || '';
    const bedLabel = info?.bedNumber || 'a bed';
    setShowAdmitPanel(false);
    resetConsultationForm();
    setHistoryVersion((v) => v + 1);
    loadQueue();
    flashSuccess(
      `${selectedName} admitted to ${bedLabel}. Consultation saved and token ${tokenNumber} closed.`
    );
  };

  // Pick-only: a disease is added only by choosing it from the list.
  const pickDiagnosis = (disease) => {
    setDiagnosisMessage('');
    if (!disease.code) {
      setDiagnosisMessage(
        `"${disease.label}" has no verified ICD-10 code, so it cannot be used as a diagnosis.`
      );
      return;
    }
    if (selectedDiagnoses.some((d) => d.id === disease.id)) {
      setDiagnosisMessage(`"${disease.label}" is already selected.`);
      return;
    }
    if (selectedDiagnoses.length >= MAX_DIAGNOSES) {
      setDiagnosisMessage(
        'Only a primary and one secondary diagnosis can be picked. Remove one to add another.'
      );
      return;
    }
    setSelectedDiagnoses((prev) => [...prev, disease]);
    setDiagnosisQuery('');
  };

  const removeDiagnosis = (id) => {
    setDiagnosisMessage('');
    setSelectedDiagnoses((prev) => prev.filter((d) => d.id !== id));
  };

  const toggleTest = (name) => {
    setSelectedTests((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  };

  // Copy the latest visit's medicines (not injections) into the current e-Rx
  const importPreviousMedicines = () => {
    const items = (historyView.latest?.prescriptions || []).filter((px) => px.itemType !== 'INJECTION');
    if (items.length === 0) return;
    setMedicines(
      items.map((px) => ({
        ...newItemRow('MEDICINE'),
        drugName: px.name,
        dosage: px.dosage,
        frequency: FREQUENCY_OPTIONS.includes(px.frequency) ? px.frequency : 'Once Daily (OD)',
        duration: px.duration || '5 Days',
        instructions: px.instructions || 'After meals'
      }))
    );
  };

  // Outside-hospital record: saved as its own visit. Never touches the token or the active medicine list.
  const updateExternalMedicine = (id, field, value) => {
    setExternal((prev) => ({
      ...prev,
      medicines: prev.medicines.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    }));
  };

  const saveExternalRecord = async () => {
    setExternalError('');
    if (!selectedMrn) {
      setExternalError('No patient selected.');
      return;
    }
    if (!external.hospital.trim()) {
      setExternalError('Enter the name of the other hospital.');
      return;
    }
    if (!external.visitDate) {
      setExternalError('Enter the date of the visit at the other hospital.');
      return;
    }
    if (!external.diagnosis.trim()) {
      setExternalError('Enter the diagnosis from the other hospital.');
      return;
    }
    const medicinePayload = external.medicines
      .filter((r) => r.drugName.trim())
      .map((r) => toPayloadItem(r, 'MEDICINE'));
    setExternalSaving(true);
    try {
      await clinicalService.createEncounter({
        patient_mrn: selectedMrn,
        visit_source: 'EXTERNAL',
        facility: external.hospital.trim(),
        visit_date: external.visitDate,
        doctor_name: external.doctorName.trim() || 'Not recorded',
        primary_diagnosis: external.diagnosis.trim(),
        clinical_remarks: external.notes.trim(),
        prescriptions: medicinePayload
      });
      setExternal(makeEmptyExternal());
      setExternalOpen(false);
      setHistoryVersion((v) => v + 1);
      flashSuccess('Outside-hospital record saved to the patient history.');
    } catch (err) {
      console.error('[DoctorConsultationPage] External record save failed:', err?.response?.data || err?.message);
      setExternalError(`Outside-hospital record not saved. ${getErrorMessage(err)}`);
    } finally {
      setExternalSaving(false);
    }
  };

  // Sign & Conclude: one request. The backend saves the encounter and closes the token together.
  // If it fails, nothing is saved and the token stays open.
  const handleCompleteConsultation = async (e) => {
    e.preventDefault();
    if (!selectedPatient || isSubmitting || isCompleted) return;
    setSaveError('');

    if (!primaryDiagnosis) {
      setSaveError('Pick the primary diagnosis from the disease list before signing.');
      return;
    }

    const tokenId = selectedPatient.id;
    const patientName = selectedName;
    const orderedCount = selectedTests.length;
    const validMeds = medicines.filter((r) => r.drugName.trim());
    const validInjections = injections.filter((r) => r.drugName.trim());
    const badInjection = validInjections.find((r) => !r.route);
    if (badInjection) {
      setSaveError(`Choose a route (IV, IM or SC) for "${badInjection.drugName.trim()}".`);
      return;
    }

    const encounterPayload = {
      patient_mrn: selectedMrn,
      doctor_name: displayName,
      token_id: String(tokenId),
      token_number: selectedPatient.tokenNumber || selectedPatient.token || null,
      first_visit: isFirstVisit && !hasPriorRecord,
      subjective: subjectiveNotes,
      objective: objectiveFindings,
      assessment: assessmentNotes,
      plan: planNotes,
      primary_diagnosis: primaryDiagnosis.label,
      secondary_diagnosis: secondaryDiagnosis ? secondaryDiagnosis.label : null,
      clinical_remarks: '',
      recommended_tests: selectedTests,
      prescriptions: [
        ...validMeds.map((r) => toPayloadItem(r, 'MEDICINE')),
        ...validInjections.map((r) => toPayloadItem(r, 'INJECTION'))
      ]
    };

    setIsSubmitting(true);
    try {
      await clinicalService.createEncounter(encounterPayload);
    } catch (err) {
      console.error('[DoctorConsultationPage] Encounter save failed:', err?.response?.data || err?.message);
      setSaveError(`Consultation not saved. ${getErrorMessage(err)}`);
      setIsSubmitting(false);
      // 409 means the server already has a consultation for this token; refresh so the queue matches
      if (err?.response?.status === 409) await loadQueue();
      return;
    }

    // Local copies for other pages that still read these keys (to be removed when those pages move to the backend)
    try {
      const allItems = [...validMeds, ...validInjections];
      const newPrescriptionEntry = {
        id: `RX-${Date.now()}`,
        patientMrn: selectedMrn,
        patientName,
        doctorName: displayName,
        clinicianId,
        date: new Date().toLocaleDateString(),
        diagnoses: selectedDiagnoses,
        notes: { subjectiveNotes, objectiveFindings, assessmentNotes, planNotes },
        medications: allItems
      };
      const existingRx = JSON.parse(localStorage.getItem(PRESCRIPTIONS_KEY) || '[]');
      localStorage.setItem(PRESCRIPTIONS_KEY, JSON.stringify([newPrescriptionEntry, ...existingRx]));
      const auditLog = JSON.parse(localStorage.getItem(AUDIT_LOG_KEY) || '[]');
      const newAudit = {
        id: `LOG-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorName: displayName,
        actorId: clinicianId,
        actorRole: 'doctor',
        action: 'CONSULTATION_COMPLETED',
        details: `Concluded consultation for ${patientName} (${selectedMrn}) with ${allItems.length} prescribed items and ${orderedCount} tests ordered.`
      };
      localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify([newAudit, ...auditLog]));
    } catch (err) {
      console.warn('[DoctorConsultationPage] Local copy not written:', err);
    }

    await loadQueue();
    setHistoryVersion((v) => v + 1);
    resetConsultationForm();
    setIsSubmitting(false);
    flashSuccess(
      `Consultation concluded and synced.${orderedCount > 0 ? ` ${orderedCount} test(s) ordered.` : ''}`
    );
  };

  // Queue search (emergency tokens first)
  const filteredQueue = useMemo(() => {
    const query = searchTerm.toLowerCase();
    return sortedQueue.filter((p) => {
      const name = String(p.patientName || p.patient_name || '').toLowerCase();
      const mrn = String(p.mrn || p.patient_mrn || '').toLowerCase();
      const token = String(p.tokenNumber || p.token || '').toLowerCase();
      return name.includes(query) || mrn.includes(query) || token.includes(query);
    });
  }, [sortedQueue, searchTerm]);

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-800 antialiased p-6 lg:p-8 space-y-8 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-700 mb-1">
            <Stethoscope className="w-4 h-4 text-rose-600" />
            <span>Physician Chamber • Live OPD Consultation & e-Rx</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Clinical Consultation Suite
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Examine active queue patients, review past disease history, and issue digital prescriptions.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleManualRefresh}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-sm hover:bg-slate-50 transition-all ${
              isRefreshing ? 'opacity-70' : ''
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync Queue</span>
          </button>
          <div className="px-3.5 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-rose-600" />
            <span>
              {displayName} • <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
            </span>
          </div>
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${
              backendOnline
                ? 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
                : 'bg-amber-50 border-amber-200/80 text-amber-800'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span>{backendOnline ? 'API Connected' : 'Local Queue'}</span>
          </div>
        </div>
      </div>

      {/* Main Grid: Left OPD Queue Sidebar | Right Clinical Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: OPD Queue List */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Today's OPD Queue ({opdQueue.length})
              </h2>
              <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full">
                Chamber 302
              </span>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search token, name, MRN..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all bg-slate-50/50"
              />
            </div>
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredQueue.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {opdQueue.length === 0 ? 'No open tokens in the queue.' : 'No patients match the search term.'}
                </div>
              ) : (
                filteredQueue.map((patient) => {
                  const isSelected = selectedId === patient.id;
                  const emergency = isEmergencyToken(patient);
                  const tokenStr = String(patient.tokenNumber || patient.token || 'TK-000');
                  const ptName = patient.patientName || patient.patient_name || 'Patient';
                  const ptMrn = patient.mrn || patient.patient_mrn || 'MRN-000000';
                  return (
                    <button
                      key={patient.id}
                      type="button"
                      onClick={() => setSelectedId(patient.id)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-rose-50/70 border-rose-300 ring-2 ring-rose-500/20 shadow-sm'
                          : emergency
                            ? 'bg-red-50/60 border-red-200 hover:border-red-300'
                            : 'bg-white border-slate-200/70 hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 tabular-nums ${
                            isSelected
                              ? 'bg-rose-600 text-white shadow-sm'
                              : emergency
                                ? 'bg-red-100 text-red-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tokenStr.replace(/^(OPD-|TK-)/, '#')}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-slate-900 truncate">{ptName}</h4>
                            <span className="text-[10px] text-slate-500 font-medium tabular-nums">{ptMrn}</span>
                          </div>
                          <span className="text-[11px] text-slate-500 block">
                            Slot: {patient.estimatedTime || patient.estimated_time || 'Now'} • {patient.department || 'General OPD'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                          emergency ? 'bg-red-600 text-white border-red-700' : statusBadgeClass(patient.status)
                        }`}
                      >
                        {emergency ? 'Emergency' : formatStatus(patient.status)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Active Patient Consultation Workspace */}
        <div className="lg:col-span-8 space-y-6">
          {successMessage && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          {selectedPatient ? (
            <div className="space-y-6">
              {/* Active Patient Hero Card */}
              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center font-bold text-lg border border-rose-100">
                      {selectedName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900 capitalize">{selectedName}</h2>
                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 tabular-nums">
                          {selectedMrn}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Token{' '}
                        <span className="tabular-nums font-semibold">
                          {selectedPatient.tokenNumber || selectedPatient.token || selectedPatient.id}
                        </span>{' '}
                        • Registered for {selectedPatient.department || 'General OPD'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedIsEmergency && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-red-600 text-white border border-red-700">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Emergency</span>
                      </span>
                    )}
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold border ${statusBadgeClass(selectedPatient.status)}`}
                    >
                      {formatStatus(selectedPatient.status)}
                    </span>
                    <button
                      type="button"
                      onClick={() => (showAdmitPanel ? setShowAdmitPanel(false) : openAdmitPanel())}
                      disabled={admissionView.loading || admissionView.isAdmitted || isCompleted || isSubmitting}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 ${
                        admissionView.isAdmitted
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                      }`}
                    >
                      <Bed className="w-3.5 h-3.5" />
                      <span>
                        {admissionView.loading
                          ? 'Checking admission...'
                          : admissionView.isAdmitted
                            ? `Admitted to ${admissionView.bed || 'a bed'}`
                            : showAdmitPanel
                              ? 'Close admit panel'
                              : 'Admit to ward'}
                      </span>
                    </button>
                  </div>
                </div>

                {admissionView.isAdmitted && (
                  <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Admitted to <span className="font-bold">{admissionView.bed}</span>. The consultation is
                      saved and the token is closed. Orders and the bill are in the history panel below.
                    </span>
                  </div>
                )}

                {admissionView.error && (
                  <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{admissionView.error}</span>
                  </div>
                )}

                {/* Previous Visit History (from the backend only) */}
                <div className="mt-5 p-5 rounded-2xl bg-gradient-to-br from-amber-50/60 to-orange-50/40 border border-amber-200/80 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-amber-200/60">
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-amber-700" />
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-950">
                        Patient Prior Visit Record & Medication History
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-amber-800">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {hasPriorRecord
                          ? `${historyView.count} visit(s) on record • Latest visit: ${historyView.latest?.visitDate || '-'}`
                          : 'No prior visits'}
                      </span>
                    </div>
                  </div>

                  {historyView.loading ? (
                    <p className="text-xs text-amber-900">Loading patient history...</p>
                  ) : historyView.error ? (
                    <p className="text-xs text-rose-800">Could not load history from the server. Press Sync Queue to retry.</p>
                  ) : !historyView.latest ? (
                    <p className="text-xs text-amber-900">No previous consultations recorded for this patient.</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                            Last Attending Clinician
                          </span>
                          <div className="font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                            <Stethoscope className="w-3.5 h-3.5 text-amber-700" />
                            <span>{historyView.latest.doctorName}</span>
                            {historyView.latest.specialty && (
                              <span className="text-slate-400 font-normal">({historyView.latest.specialty})</span>
                            )}
                          </div>
                          <div className="mt-2">
                            {historyView.latest.visitSource === 'EXTERNAL' ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
                                <Building2 className="w-3 h-3" />
                                Outside hospital: {historyView.latest.facility || 'Not recorded'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                This hospital
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                            Prior Diagnosis
                          </span>
                          <div className="font-bold text-slate-800 mt-0.5">
                            {historyView.latest.primaryDiagnosis}
                          </div>
                          {historyView.latest.visitDate && (
                            <div className="text-[11px] text-slate-500 mt-1">Visit date: {historyView.latest.visitDate}</div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                            <Pill className="w-3.5 h-3.5 text-amber-700" />
                            Previous Prescribed Medication Record
                          </span>
                          <button
                            type="button"
                            onClick={importPreviousMedicines}
                            disabled={!historyView.latest.prescriptions.some((px) => px.itemType !== 'INJECTION')}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 transition-colors shadow-xs disabled:opacity-40"
                            title="Copy the last visit's medicines into the current prescription"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Renew / Copy Medicines to Current Rx</span>
                          </button>
                        </div>
                        {historyView.latest.prescriptions.length === 0 ? (
                          <p className="text-[11px] text-amber-900">No medicines were recorded at the last visit.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {historyView.latest.prescriptions.map((med) => (
                              <div
                                key={med.key}
                                className="p-2.5 rounded-xl bg-white/90 border border-amber-200/70 text-xs space-y-1"
                              >
                                <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                  {med.itemType === 'INJECTION' ? (
                                    <Syringe className="w-3 h-3 text-violet-700 shrink-0" />
                                  ) : (
                                    <Pill className="w-3 h-3 text-amber-700 shrink-0" />
                                  )}
                                  <span className="truncate">{med.name}</span>
                                </div>
                                <div className="text-[11px] text-amber-900 font-medium tabular-nums">
                                  {med.itemType === 'INJECTION' && med.route ? `${med.route} • ` : ''}
                                  {[med.dosage, med.frequency].filter(Boolean).join(' • ') || '-'}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {[med.duration, med.instructions].filter(Boolean).join(' • ')}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        {historyView.latest.clinicalRemarks && (
                          <p className="text-[11px] text-slate-600 bg-white/60 p-2 rounded-lg border border-amber-100 italic">
                            <span className="font-semibold not-italic text-slate-700">Prior Remarks: </span>
                            "{historyView.latest.clinicalRemarks}"
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {/* Admissions and inpatient orders (backend, doctor only) */}
                  <div className="space-y-2 pt-3 border-t border-amber-200/60">
                    <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                      <Bed className="w-3.5 h-3.5 text-amber-700" />
                      Past Admissions & Inpatient Orders
                    </span>
                    {admissionHistoryView.loading ? (
                      <p className="text-[11px] text-amber-900">Loading admissions...</p>
                    ) : admissionHistoryView.error ? (
                      <p className="text-[11px] text-rose-800">
                        Could not load admissions. {admissionHistoryView.error}
                      </p>
                    ) : admissionHistoryView.items.length === 0 ? (
                      <p className="text-[11px] text-amber-900">No previous admissions.</p>
                    ) : (
                      admissionHistoryView.items.map((adm) => (
                        <div key={adm.id} className="p-3 rounded-xl bg-white/90 border border-amber-200/70 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-900">
                                {adm.ward || 'Ward'} · {adm.bed || '-'}
                              </span>
                              <span className="text-slate-500 ml-2">
                                Admitted {formatDate(adm.admittedAt)}
                                {adm.dischargedAt ? ` · Discharged ${formatDate(adm.dischargedAt)}` : ''}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                adm.isActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {adm.isActive ? 'Active' : 'Discharged'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">Diagnosis: {adm.diagnosis}</div>
                          {adm.orders.length === 0 ? (
                            <p className="text-[11px] text-slate-500">No orders on this admission.</p>
                          ) : (
                            <div className="space-y-1">
                              {adm.orders.map((o) => (
                                <div
                                  key={o.id}
                                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-slate-100 pt-1"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {o.itemName}
                                    <span className="text-slate-500 font-normal">
                                      {' '}· {o.orderType}
                                      {o.route ? ` ${o.route}` : ''}
                                      {o.dose ? ` · ${o.dose}` : ''}
                                      {o.frequency ? ` · ${o.frequency}` : ''}
                                    </span>
                                  </span>
                                  <span className="flex items-center gap-2">
                                    <span className="tabular-nums">{rupees(o.total)}</span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                        o.status === 'STOPPED'
                                          ? 'bg-slate-100 text-slate-600 border-slate-200'
                                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      }`}
                                    >
                                      {o.status === 'STOPPED' ? 'Stopped' : 'Active'}
                                    </span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    {/* Bill summary for the current admission (backend) */}
                    {admissionView.isAdmitted && (
                      <div className="p-3 rounded-xl bg-white/90 border border-amber-200/70 space-y-2">
                        <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                          <Receipt className="w-3.5 h-3.5 text-amber-700" />
                          Current Admission Bill
                        </span>
                        {billView.loading ? (
                          <p className="text-[11px] text-amber-900">Loading bill...</p>
                        ) : billView.error ? (
                          <p className="text-[11px] text-rose-800">Could not load bill. {billView.error}</p>
                        ) : billView.data ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                              <span className="text-[10px] text-slate-500 uppercase block">Deposit paid</span>
                              <span className="font-bold tabular-nums">{rupees(billView.data.depositPaid)}</span>
                            </div>
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                              <span className="text-[10px] text-slate-500 uppercase block">Active orders</span>
                              <span className="font-bold tabular-nums">{rupees(billView.data.activeOrdersTotal)}</span>
                            </div>
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                              <span className="text-[10px] text-slate-500 uppercase block">Stopped orders (still billed)</span>
                              <span className="font-bold tabular-nums">{rupees(billView.data.stoppedOrdersTotal)}</span>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Footer actions: first-visit checkbox (no record only) and outside-hospital entry (always) */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-amber-200/60">
                    {!hasPriorRecord && !historyView.loading && !historyView.error && (
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isFirstVisit}
                          onChange={(e) => setIsFirstVisit(e.target.checked)}
                          className="accent-rose-600"
                        />
                        <span>First-time visit (no prior record)</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setExternalError('');
                        setExternalOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-violet-200 text-violet-800 text-xs font-semibold hover:bg-violet-50 transition-colors"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{externalOpen ? 'Hide outside-hospital entry' : 'Patient visited another hospital'}</span>
                    </button>
                  </div>

                  {/* Outside-hospital record entry */}
                  {externalOpen && (
                    <div className="p-4 rounded-2xl bg-white border border-violet-200 space-y-4">
                      <div>
                        <h4 className="text-xs font-bold text-violet-900 uppercase tracking-wide">
                          Outside-hospital record (entered manually)
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Saved to this patient's history only. It does not change the active medicine list or the queue.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Hospital name
                          </label>
                          <input
                            type="text"
                            value={external.hospital}
                            onChange={(e) => setExternal((p) => ({ ...p, hospital: e.target.value }))}
                            placeholder="e.g. City General Hospital"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-600"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Visit date
                          </label>
                          <input
                            type="date"
                            value={external.visitDate}
                            onChange={(e) => setExternal((p) => ({ ...p, visitDate: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-600"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Doctor there (optional)
                          </label>
                          <input
                            type="text"
                            value={external.doctorName}
                            onChange={(e) => setExternal((p) => ({ ...p, doctorName: e.target.value }))}
                            placeholder="e.g. Dr. Ahmed"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-600"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Diagnosis
                          </label>
                          <input
                            type="text"
                            value={external.diagnosis}
                            onChange={(e) => setExternal((p) => ({ ...p, diagnosis: e.target.value }))}
                            placeholder="e.g. Essential hypertension"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-600"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                          Notes (optional)
                        </label>
                        <textarea
                          rows={2}
                          value={external.notes}
                          onChange={(e) => setExternal((p) => ({ ...p, notes: e.target.value }))}
                          className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-600"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                            Medicines given there
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExternal((p) => ({ ...p, medicines: [...p.medicines, newItemRow('MEDICINE')] }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 text-[11px] font-semibold hover:bg-violet-100"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add medicine</span>
                          </button>
                        </div>
                        {external.medicines.map((row) => (
                          <ItemRow
                            key={row.id}
                            row={row}
                            kind="MEDICINE"
                            onChange={(field, value) => updateExternalMedicine(row.id, field, value)}
                            onRemove={() =>
                              setExternal((p) => ({ ...p, medicines: p.medicines.filter((r) => r.id !== row.id) }))
                            }
                          />
                        ))}
                      </div>
                      {externalError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>{externalError}</span>
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setExternalOpen(false);
                            setExternalError('');
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveExternalRecord}
                          disabled={externalSaving}
                          className="px-4 py-2 rounded-xl bg-violet-700 text-white text-xs font-bold hover:bg-violet-800 disabled:opacity-50"
                        >
                          {externalSaving ? 'Saving...' : 'Save outside-hospital record'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Admit to ward panel (one step: admits, saves this consultation, closes the token) */}
              {showAdmitPanel && !admissionView.isAdmitted && (
                <AdmitToWardPanel
                  key={`${selectedId}-admit`}
                  patientMrn={selectedMrn}
                  patientName={selectedName}
                  tokenId={selectedId}
                  tokenNumber={selectedPatient.tokenNumber || selectedPatient.token || ''}
                  initial={admitInitial}
                  onAdmitted={handleAdmitted}
                  onClose={() => setShowAdmitPanel(false)}
                />
              )}

              {/* Consultation & Electronic Prescription Form */}
              <form onSubmit={handleCompleteConsultation} className="space-y-6">
                {/* Clinical Notes (SOAP Format) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <FileText className="w-4 h-4 text-rose-600" />
                      <span>Clinical Examination & SOAP Notes</span>
                    </h3>
                    <div className="sm:w-72">
                      <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                        Attending doctor (auto-filled)
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        readOnly
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 text-slate-700"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                        Subjective: Symptoms & Patient Complaint
                      </label>
                      <textarea
                        rows={3}
                        value={subjectiveNotes}
                        onChange={(e) => setSubjectiveNotes(e.target.value)}
                        placeholder="e.g. 3-day history of elevated morning blood pressure, mild occipital headache, no chest pain..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                        Objective: Physical Findings & Vitals Review
                      </label>
                      <textarea
                        rows={3}
                        value={objectiveFindings}
                        onChange={(e) => setObjectiveFindings(e.target.value)}
                        placeholder="e.g. BP 138/88 mmHg, HR 74 bpm regular, lungs clear to auscultation bilaterally..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">Assessment</label>
                      <textarea
                        rows={3}
                        value={assessmentNotes}
                        onChange={(e) => setAssessmentNotes(e.target.value)}
                        placeholder="e.g. Essential hypertension, partly controlled on current therapy..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">Plan</label>
                      <textarea
                        rows={3}
                        value={planNotes}
                        onChange={(e) => setPlanNotes(e.target.value)}
                        placeholder="e.g. Continue medicines, low-salt diet, review in 4 weeks..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Diagnosis (pick-only, from the disease master) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <HeartPulse className="w-4 h-4 text-rose-600" />
                      <span>Clinical Diagnosis (ICD-10)</span>
                    </h3>
                    <span className="text-xs text-slate-400">Pick from the disease list. Primary is required.</span>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Type a disease name, e.g. Hypertension, Diabetes, Malaria..."
                      value={diagnosisQuery}
                      onChange={(e) => setDiagnosisQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                    />
                    {diagnosisQuery.trim() && (
                      <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl z-20 max-h-56 overflow-y-auto p-2 space-y-1">
                        {diseaseSearching && diseaseResults.length === 0 ? (
                          <div className="p-2.5 text-xs text-slate-400">Searching disease list...</div>
                        ) : diseaseSearchError ? (
                          <div className="p-2.5 text-xs text-rose-700">{diseaseSearchError}</div>
                        ) : diseaseResults.length === 0 ? (
                          <div className="p-2.5 text-xs text-slate-400">
                            No disease matches "{diagnosisQuery.trim()}".
                          </div>
                        ) : (
                          diseaseResults.map((d) => {
                            const picked = selectedDiagnoses.some((x) => x.id === d.id);
                            const noCode = !d.code;
                            return (
                              <button
                                key={d.id}
                                type="button"
                                disabled={noCode || picked}
                                onClick={() => pickDiagnosis(d)}
                                className={`w-full text-left p-2.5 rounded-xl text-xs flex items-center justify-between gap-3 transition-colors ${
                                  noCode
                                    ? 'text-slate-400 cursor-not-allowed'
                                    : picked
                                      ? 'text-slate-400 bg-slate-50 cursor-default'
                                      : 'text-slate-800 hover:bg-rose-50'
                                }`}
                              >
                                <span className="font-semibold">{d.label}</span>
                                <span className="text-[10px] font-bold uppercase tabular-nums">
                                  {noCode
                                    ? 'No ICD-10 code'
                                    : picked
                                      ? 'Selected'
                                      : `ICD-10 ${d.code}`}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {diagnosisMessage && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{diagnosisMessage}</span>
                    </div>
                  )}

                  {selectedDiagnoses.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {selectedDiagnoses.map((diag, index) => (
                        <span
                          key={diag.id}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-900"
                        >
                          <span className="text-[10px] font-bold uppercase text-rose-600">
                            {index === 0 ? 'Primary' : 'Secondary'}
                          </span>
                          <span>{diag.label}</span>
                          <span className="font-bold text-rose-700 tabular-nums">(ICD-10 {diag.code})</span>
                          <button
                            type="button"
                            onClick={() => removeDiagnosis(diag.id)}
                            className="text-rose-400 hover:text-rose-700 ml-1 text-xs font-bold"
                            title="Remove"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {!primaryDiagnosis && (
                    <p className="text-[11px] text-slate-500">No primary diagnosis picked yet.</p>
                  )}
                </div>

                {/* Lab & Imaging Orders (fixed checklist) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        <FlaskConical className="w-4 h-4 text-rose-600" />
                        <span>Recommended Tests & Imaging</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Ticked tests appear in the patient's lab history as pending until a report is uploaded.
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full">
                      {selectedTests.length} selected
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {TEST_GROUPS.map((group) => (
                      <div key={group.group} className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2">
                        <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">{group.group}</div>
                        {group.tests.map((test) => (
                          <label key={test} className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTests.includes(test)}
                              onChange={() => toggleTest(test)}
                              className="accent-rose-600 mt-0.5"
                            />
                            <span>{test}</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Medicines (tablets, syrups, etc.) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        <Pill className="w-4 h-4 text-rose-600" />
                        <span>Medicines (e-Rx)</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Oral and topical medicines. Injections go in the section below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMedicines((prev) => [...prev, newItemRow('MEDICINE')])}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-rose-700" />
                      <span>Add Medicine</span>
                    </button>
                  </div>
                  <div className="space-y-3">
                    {medicines.length === 0 && <p className="text-xs text-slate-400">No medicines added.</p>}
                    {medicines.map((row) => (
                      <ItemRow
                        key={row.id}
                        row={row}
                        kind="MEDICINE"
                        onChange={(field, value) => updateRow(setMedicines, row.id, field, value)}
                        onRemove={() => removeRow(setMedicines, row.id)}
                      />
                    ))}
                  </div>
                </div>

                {/* Injections (separate from medicines) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        <Syringe className="w-4 h-4 text-violet-700" />
                        <span>Injections</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">Each injection needs a route: IV, IM or SC.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInjections((prev) => [...prev, newItemRow('INJECTION')])}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-50 border border-violet-200 text-violet-800 hover:bg-violet-100 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-violet-700" />
                      <span>Add Injection</span>
                    </button>
                  </div>
                  {injections.length === 0 ? (
                    <p className="text-xs text-slate-400">No injections ordered.</p>
                  ) : (
                    <div className="space-y-3">
                      {injections.map((row) => (
                        <ItemRow
                          key={row.id}
                          row={row}
                          kind="INJECTION"
                          onChange={(field, value) => updateRow(setInjections, row.id, field, value)}
                          onRemove={() => removeRow(setInjections, row.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Save error */}
                {saveError && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{saveError}</span>
                  </div>
                )}

                {/* Submit Action Bar */}
                <div className="flex items-center justify-between pt-2">
                  <div className="text-xs text-slate-500">
                    Signing as <span className="font-semibold text-slate-800">{displayName}</span>{' '}
                    • <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
                    <span className="block text-slate-400 mt-1">
                      Sign & Conclude saves the consultation and closes the token in one step.
                    </span>
                    {isCompleted && (
                      <span className="block text-rose-700 font-semibold mt-1">
                        This token is already completed.
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting || isCompleted}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-md shadow-rose-600/20 transition-all disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <span>Saving consultation...</span>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Sign & Conclude Consultation</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-12 text-center space-y-4">
              <Stethoscope className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Patient Selected from OPD Queue</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Select a waiting token from the left queue list to begin the clinical examination and review past records.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
