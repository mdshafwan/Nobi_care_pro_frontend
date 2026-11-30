import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { queueService, opsService, clinicalService } from '../../services/api';
import AdmitToWardPanel from '../../components/doctor/AdmitToWardPanel';
import VitalsPanel from '../../components/doctor/VitalsPanel';
import {
  Users,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  RotateCw,
  Activity,
  Bed,
  Search,
  X,
  FileCheck,
  Check,
  Pill,
  Plus,
  Trash2,
  Building,
  Stethoscope,
  ChevronRight,
  Send
} from 'lucide-react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
// ---------------------------------------------------------------------------
// Local cache handling
// ---------------------------------------------------------------------------
const TRIAGE_CACHE_VERSION = 'db-v4';
const TRIAGE_CACHE_KEYS = [
  'hospital_triage_queue',
  'hospital_my_caseload',
  'hospital_ward_master',
  'hospital_recovered_archive',
];
function migrateTriageCache() {
  try {
    if (localStorage.getItem('hospital_triage_cache_version') !== TRIAGE_CACHE_VERSION) {
      TRIAGE_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
      localStorage.setItem('hospital_triage_cache_version', TRIAGE_CACHE_VERSION);
    }
  } catch (e) {
    console.warn('Triage cache migration skipped:', e);
  }
}
migrateTriageCache();
function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
// Runs a service call safely, even if the function is missing
const callService = (fn) => Promise.resolve().then(fn);
// Accepts a raw array, or an axios-style { data: [...] } response
function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.value)) return res.value;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return null;
}
// "ESI-5", "ESI 2", "2" -> number. Defaults to 3 when unknown.
function parseEsi(value) {
  const match = String(value || '').match(/[1-5]/);
  return match ? Number(match[0]) : 3;
}
// Money in rupees with Indian digit grouping
function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}
// Turns a failed request into a readable message for the screen
function getAdmitErrorText(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join('; ');
  if (!err?.response) return 'Cannot reach the server. Check that the backend is running.';
  return err?.message || 'Unknown error.';
}
const CLOSED_QUEUE_STATUSES = ['COMPLETED', 'CANCELLED', 'DISCHARGED'];
function extractVitals(item) {
  const raw = item.vitals || {};
  const hr = item.heartRate || item.heart_rate || item.hr || raw.hr || raw.heart_rate || '—';
  const bp =
    item.bloodPressure ||
    item.blood_pressure ||
    item.bp ||
    raw.bp ||
    raw.blood_pressure ||
    (item.systolic_bp && item.diastolic_bp ? `${item.systolic_bp}/${item.diastolic_bp}` : null) ||
    '—';
  const spo2 = item.oxygenSaturation || item.oxygen_saturation || item.spo2 || raw.spo2 || '—';
  const temp = item.temperature || item.temp || raw.temp || raw.temperature || '—';
  return { hr, bp, spo2, temp };
}
// Backend OPD queue row -> triage card shape used by this page
function mapQueueRow(item, idx) {
  const esi = parseEsi(item.priority || item.triage_level || item.triageLevel);
  const name = item.patientName || item.patient_name || item.name || 'Walk-In Patient';
  const mrn = item.mrn || item.patientMrn || item.patient_mrn || `QUEUE-${item.id ?? idx}`;
  const tokenId = item.id ?? item.token_id ?? item.tokenId ?? `Q-${idx}`;
  const tokenNumber = item.tokenNumber || item.token_number || item.token || '';
  return {
    id: tokenId,
    tokenId,
    tokenNumber,
    mrn,
    name,
    patientName: name,
    age: item.age ?? null,
    gender: item.gender || '—',
    complaint:
      item.chief_complaint || item.chiefComplaint || item.complaint || 'Emergency / Outpatient consultation',
    risk: esi <= 2 ? 'HIGH' : esi === 3 ? 'MEDIUM' : 'LOW',
    esi: `ESI ${esi}`,
    wait: item.estimated_time || item.estimatedTime || '—',
    vitals: extractVitals(item),
    clinicalNote: item.clinical_note || item.clinicalNote || 'Patient awaiting physician evaluation.',
  };
}
// Backend admissions/active row -> caseload card shape used by this page
function mapAdmission(row) {
  const name = row.patientName || row.patient_name || 'Inpatient';
  return {
    id: row.id,
    admissionId: row.id,
    mrn: row.mrn || row.patientMrn || row.patient_mrn,
    name,
    patientName: name,
    age: row.age ?? null,
    gender: row.gender || '—',
    careType: 'Inpatient',
    status: 'Admitted in Ward',
    bedId: row.bedId || row.bed_id,
    bed: row.bedNumber || row.bed_number || 'Bed',
    wardName: row.ward || row.ward_name || 'General Ward',
    complaint: row.diagnosis || 'Inpatient care',
    attendingPhysician: row.attendingPhysician || row.attending_physician || '—',
    admittedAt: row.admittedAt || row.admitted_at || null,
    vitals: extractVitals(row),
    prescriptions: [],
  };
}
// Latest ward reading for one admission, in the same shape the ward row uses.
// Returns null when there is no reading or the call fails (the row then shows dashes).
async function fetchLatestWardVitals(mrn, admissionId) {
  try {
    const res = await clinicalService.getPatientVitals(mrn, admissionId);
    const rows = unwrapList(res);
    const latest = rows && rows.length > 0 ? rows[0] : null;
    if (!latest) return null;
    const dash = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));
    return {
      hr: dash(latest.heart_rate),
      bp:
        latest.systolic !== null && latest.systolic !== undefined && latest.diastolic !== null && latest.diastolic !== undefined
          ? `${latest.systolic}/${latest.diastolic}`
          : '—',
      spo2: dash(latest.spo2),
      temp: latest.temperature !== null && latest.temperature !== undefined ? `${latest.temperature} °F` : '—',
      recordedAt: latest.recorded_at || null,
    };
  } catch (e) {
    console.warn('Ward vitals not loaded:', e);
    return null;
  }
}
// Backend bed rows (flat) OR already-grouped ward objects -> ward objects with a beds array
function normalizeWards(input) {
  if (!Array.isArray(input) || input.length === 0) return [];
  const alreadyGrouped = input.every((w) => Array.isArray(w?.beds));
  if (alreadyGrouped) {
    return input.map((w) => ({ ...w, beds: w.beds || [] }));
  }
  const groups = new Map();
  input.forEach((row, idx) => {
    const wardName = row.wardName || row.ward_name || row.ward || 'General Ward';
    if (!groups.has(wardName)) {
      const rate = row.dailyRate ?? row.daily_rate ?? row.tariff ?? 0;
      groups.set(wardName, {
        id: `ward-${wardName.replace(/\s+/g, '-').toLowerCase()}`,
        name: wardName,
        code: wardName.replace(/\s+/g, '-').toUpperCase().slice(0, 12),
        floor: 'Hospital Ward',
        tariff: Number(rate),
        type: row.bedType || row.bed_type || wardName,
        beds: [],
      });
    }
    const status = String(row.status || '').toLowerCase() === 'occupied' ? 'Occupied' : 'Available';
    const isOccupied = status === 'Occupied';
    const patientName =
      row.assignedPatientName || row.current_patient_name || row.currentPatientName || null;
    const patientMrn =
      row.assignedPatientMrn || row.current_patient_mrn || row.currentPatientMrn || null;
    groups.get(wardName).beds.push({
      id: row.id ?? `BED-${idx}`,
      name: row.bedNumber || row.bed_number || row.name || `Bed ${idx + 1}`,
      status,
      patient: isOccupied ? patientName : null,
      mrn: isOccupied ? patientMrn : null,
    });
  });
  return Array.from(groups.values()).map((w) => ({
    ...w,
    totalBeds: w.beds.length,
    occupiedBeds: w.beds.filter((b) => b.status === 'Occupied').length,
  }));
}
export default function DoctorTriagePage() {
  const { user } = useAuth();
  const doctorName = user?.name || 'Attending Physician';
  const doctorStaffId = user?.badgeId || user?.id || '—';
  // Caseload (from the database; local copy is only used when offline)
  const [myCaseload, setMyCaseload] = useState(() => readLocal('hospital_my_caseload', []));
  // Triage queue
  const [incomingQueue, setIncomingQueue] = useState(() => readLocal('hospital_triage_queue', []));
  const [recoveredArchive, setRecoveredArchive] = useState(() => readLocal('hospital_recovered_archive', []));
  // Ward master (always normalized to ward objects with a beds array)
  const [wards, setWards] = useState(() => normalizeWards(readLocal('hospital_ward_master', [])));
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'caseload' | 'recovered'
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastSyncTime, setLastSyncTime] = useState('Just now');
  const [isSyncing, setIsSyncing] = useState(false);
  // Review modal (pathway choice) and the shared admission modal
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [carePathway, setCarePathway] = useState('Inpatient');
  const [admitError, setAdmitError] = useState('');
  const [isAdmitting, setIsAdmitting] = useState(false);
  const [admitPanelPatient, setAdmitPanelPatient] = useState(null);
  // Ward vitals modal (admitted patient selected from the ward rows)
  const [vitalsTarget, setVitalsTarget] = useState(null);
  // Outpatient prescription authoring
  const [prescriptionsDraft, setPrescriptionsDraft] = useState([]);
  const [rxDrugName, setRxDrugName] = useState('');
  const [rxDosage, setRxDosage] = useState('1 Tablet');
  const [rxTiming, setRxTiming] = useState({ morning: true, noon: false, night: true });
  const [rxMeal, setRxMeal] = useState('After Food');
  const [rxDuration, setRxDuration] = useState('7 Days');
  // Direct Inpatient E-Rx Authoring Modal State
  const [inpatientRxTarget, setInpatientRxTarget] = useState(null);
  const [inpatientMedName, setInpatientMedName] = useState('Atorvastatin 40mg + Aspirin 81mg');
  const [inpatientDosage, setInpatientDosage] = useState('1 Tab Daily');
  const [inpatientTiming, setInpatientTiming] = useState('After Meals (Night)');
  const [inpatientDuration, setInpatientDuration] = useState('30 Days');
  // Discharge Modal State
  const [dischargeTarget, setDischargeTarget] = useState(null);
  const [dischargeDisposition, setDischargeDisposition] = useState('Full Recovery - Discharged Home');
  const [dischargeNotes, setDischargeNotes] = useState('');
  const [dischargeError, setDischargeError] = useState('');
  const [isDischarging, setIsDischarging] = useState(false);
  // Toast State
  const [toast, setToast] = useState(null);
  // Chart refs
  const chartRef = useRef(null);
  const chartInstance = useRef(null);
  const showToast = useCallback((message) => {
    setToast(message);
    setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);
  // Sync state changes to LocalStorage (offline cache only)
  useEffect(() => {
    localStorage.setItem('hospital_triage_queue', JSON.stringify(incomingQueue));
  }, [incomingQueue]);
  useEffect(() => {
    localStorage.setItem('hospital_my_caseload', JSON.stringify(myCaseload));
  }, [myCaseload]);
  useEffect(() => {
    localStorage.setItem('hospital_recovered_archive', JSON.stringify(recoveredArchive));
  }, [recoveredArchive]);
  // Live backend sync: caseload first, then queue (minus admitted patients), then beds
  const refreshTriageData = useCallback(async () => {
    setIsSyncing(true);
    let backendOk = true;
    try {
      // 1. Ward inpatients from the database, with each one's latest ward reading
      const admissionsRes = await callService(() => opsService.getActiveAdmissions()).catch(() => null);
      const admissionRows = unwrapList(admissionsRes);
      let caseloadNext;
      if (admissionRows) {
        const rxStore = readLocal('hospital_prescriptions', []);
        caseloadNext = await Promise.all(
          admissionRows.map(async (row) => {
            const mapped = mapAdmission(row);
            const latest = await fetchLatestWardVitals(mapped.mrn, mapped.admissionId);
            return {
              ...mapped,
              vitals: latest || mapped.vitals,
              prescriptions: rxStore.filter((rx) => rx.admissionId && rx.admissionId === mapped.admissionId),
            };
          })
        );
      } else {
        backendOk = false;
        caseloadNext = readLocal('hospital_my_caseload', []);
      }
      setMyCaseload(caseloadNext);
      // 2. Live OPD/ER queue, without patients who are already admitted
      const admittedMrns = new Set(caseloadNext.map((c) => c.mrn).filter(Boolean));
      const queueRes = await callService(() => queueService.getActiveQueue()).catch(() => null);
      const queueRows = unwrapList(queueRes);
      if (queueRows) {
        const mapped = queueRows
          .filter((row) => !CLOSED_QUEUE_STATUSES.includes(String(row.status || '').toUpperCase()))
          .map(mapQueueRow)
          .filter((p) => !admittedMrns.has(p.mrn));
        setIncomingQueue(mapped);
      } else {
        backendOk = false;
        setIncomingQueue(readLocal('hospital_triage_queue', []));
      }
      // 3. Live beds
      const bedsRes = await callService(() => opsService.getBeds()).catch(() => null);
      const bedRows = unwrapList(bedsRes);
      if (bedRows) {
        const nextWards = normalizeWards(bedRows);
        setWards(nextWards);
        localStorage.setItem('hospital_ward_master', JSON.stringify(nextWards));
      } else {
        backendOk = false;
        setWards(normalizeWards(readLocal('hospital_ward_master', [])));
      }
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      showToast(
        backendOk
          ? 'Live ER Queue, Ward Beds & Inpatients synced'
          : 'Synced with local cache (Offline Mode)'
      );
    } catch (e) {
      console.warn('Backend sync fallback to local storage:', e);
      setWards(normalizeWards(readLocal('hospital_ward_master', [])));
      setMyCaseload(readLocal('hospital_my_caseload', []));
      setIncomingQueue(readLocal('hospital_triage_queue', []));
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      showToast('Synced with local cache (Offline Mode)');
    } finally {
      setIsSyncing(false);
    }
  }, [showToast]);
  // Initial load
  useEffect(() => {
    refreshTriageData();
  }, [refreshTriageData]);
  // Storage event listener for multi-tab sync
  useEffect(() => {
    const handleStorage = () => {
      refreshTriageData();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [refreshTriageData]);
  // Acuity Chart
  useEffect(() => {
    if (!chartRef.current) return;
    const high = incomingQueue.filter((p) => p.risk === 'HIGH').length;
    const med = incomingQueue.filter((p) => p.risk === 'MEDIUM').length;
    const low = incomingQueue.filter((p) => p.risk === 'LOW').length;
    if (chartInstance.current) {
      chartInstance.current.data.datasets[0].data = [high, med, low];
      chartInstance.current.update();
    } else {
      const ctx = chartRef.current.getContext('2d');
      chartInstance.current = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: ['High Risk', 'Medium Risk', 'Low Risk'],
          datasets: [
            {
              data: [high, med, low],
              backgroundColor: ['#e11d48', '#f59e0b', '#10b981'],
              borderWidth: 0,
              hoverOffset: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' },
                padding: 12,
                usePointStyle: true,
                pointStyle: 'circle',
              },
            },
          },
          cutout: '72%',
        },
      });
    }
    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
        chartInstance.current = null;
      }
    };
  }, [incomingQueue]);
  // Open intake review modal
  const handleOpenReview = (patient) => {
    const pName = patient.name || patient.patientName || 'Patient';
    setSelectedPatient({ ...patient, name: pName, patientName: pName });
    setCarePathway('Inpatient');
    setPrescriptionsDraft([]);
    setRxDrugName('');
    setAdmitError('');
  };
  const handleAddPrescriptionDraft = (e) => {
    e.preventDefault();
    if (!rxDrugName.trim()) return;
    const timingList = [];
    if (rxTiming.morning) timingList.push('Morning');
    if (rxTiming.noon) timingList.push('Noon');
    if (rxTiming.night) timingList.push('Night');
    const newRx = {
      id: `RX-${Date.now().toString().slice(-4)}`,
      medication: rxDrugName.trim(),
      dosage: rxDosage,
      timing: timingList.length > 0 ? timingList : ['Morning'],
      meal: rxMeal,
      duration: rxDuration,
    };
    setPrescriptionsDraft([...prescriptionsDraft, newRx]);
    setRxDrugName('');
  };
  const handleRemovePrescriptionDraft = (id) => {
    setPrescriptionsDraft(prescriptionsDraft.filter((item) => item.id !== id));
  };
  const logAuditEvent = (action, details, status = 'SUCCESS') => {
    try {
      const auditLog = readLocal('hospital_audit_log', []);
      auditLog.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: doctorName,
        role: 'doctor',
        action,
        details,
        status,
      });
      localStorage.setItem('hospital_audit_log', JSON.stringify(auditLog));
    } catch (e) {
      console.error('Audit logging failed', e);
    }
  };
  // Saves the drafted outpatient prescriptions to the local mirror (used by CareMessages)
  const saveDraftPrescriptions = (resolvedName) => {
    const globalPrescriptions = readLocal('hospital_prescriptions', []);
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const newGlobalRx = prescriptionsDraft.map((rx) => ({
      ...rx,
      admissionId: null,
      patientMrn: selectedPatient.mrn,
      mrn: selectedPatient.mrn,
      patientName: resolvedName,
      prescribedBy: doctorName,
      doctorName: doctorName,
      prescribedDate: todayLabel,
      date: todayLabel,
      takenToday: false,
    }));
    localStorage.setItem('hospital_prescriptions', JSON.stringify([...newGlobalRx, ...globalPrescriptions]));
  };
  // Inpatient: open the shared AdmitToWardPanel modal with prefilled data
  // Outpatient: close the consult on the backend first, then update local mirrors
  const handleCommitClinicalAction = async () => {
    if (!selectedPatient || isAdmitting) return;
    setAdmitError('');
    const resolvedName = selectedPatient.name || selectedPatient.patientName || 'Registered Patient';
    const currentTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    // ---- INPATIENT ----
    if (carePathway === 'Inpatient') {
      if (!selectedPatient.id && !selectedPatient.tokenId) {
        setAdmitError('Admission not opened. This patient has no open token.');
        return;
      }
      setAdmitPanelPatient({ ...selectedPatient, name: resolvedName, patientName: resolvedName });
      setSelectedPatient(null);
      return;
    }
    // ---- OUTPATIENT ----
    const targetTokenId = selectedPatient.tokenId || selectedPatient.id;
    if (!targetTokenId) {
      setAdmitError('Consultation not closed. This patient has no open token.');
      return;
    }
    setIsAdmitting(true);
    try {
      await queueService.updateQueueStatus(targetTokenId, 'COMPLETED');
    } catch (err) {
      setAdmitError(`Consultation not closed. ${getAdmitErrorText(err)}`);
      setIsAdmitting(false);
      return;
    }
    // Backend closed the token. Now update local mirrors.
    saveDraftPrescriptions(resolvedName);
    const patientAdmissions = readLocal('hospital_patient_admissions', {});
    patientAdmissions[selectedPatient.mrn] = {
      patientName: resolvedName,
      age: selectedPatient.age,
      gender: selectedPatient.gender,
      careType: 'Outpatient',
      ward: 'Outpatient Clinic',
      bed: 'N/A',
      status: 'Prescribed & Discharged',
      admittedAt: currentTimeStr,
      attendingPhysician: doctorName,
      diagnosis: selectedPatient.complaint,
      vitals: selectedPatient.vitals,
    };
    localStorage.setItem('hospital_patient_admissions', JSON.stringify(patientAdmissions));
    logAuditEvent(
      'OUTPATIENT_CONSULT_RX',
      `Patient ${resolvedName} (${selectedPatient.mrn}) outpatient consult complete. Prescriptions: ${prescriptionsDraft.length}`
    );
    const updatedRecovered = [
      {
        id: selectedPatient.id,
        mrn: selectedPatient.mrn,
        name: resolvedName,
        diagnosis: selectedPatient.complaint,
        careType: 'Outpatient Clinic',
        dischargeTime: currentTimeStr,
        outcome: 'Consultation Complete - Prescriptions Issued',
      },
      ...recoveredArchive,
    ];
    setRecoveredArchive(updatedRecovered);
    setIsAdmitting(false);
    setSelectedPatient(null);
    await refreshTriageData();
    showToast(`${resolvedName} consultation complete & prescriptions dispensed`);
    setActiveTab('recovered');
    window.dispatchEvent(new Event('storage'));
  };
  // Called by AdmitToWardPanel after the backend has saved the admission
  const handleAdmitted = async (result) => {
    const patient = admitPanelPatient;
    setAdmitPanelPatient(null);
    if (!patient) return;
    const resolvedName = patient.name || patient.patientName || 'Patient';
    const admission = result?.admission || {};
    const wardName = admission.ward || 'Ward';
    const bedName = admission.bedNumber || 'Bed';
    const currentTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    // Local mirror for older client views (CareMessages, Patient Overview)
    const patientAdmissions = readLocal('hospital_patient_admissions', {});
    patientAdmissions[patient.mrn] = {
      patientName: resolvedName,
      age: patient.age,
      gender: patient.gender,
      careType: 'Inpatient',
      ward: wardName,
      bed: bedName,
      status: 'Admitted in Ward',
      admittedAt: currentTimeStr,
      attendingPhysician: doctorName,
      diagnosis: admission.diagnosis || patient.complaint,
      vitals: patient.vitals,
    };
    localStorage.setItem('hospital_patient_admissions', JSON.stringify(patientAdmissions));
    logAuditEvent(
      'WARD_BED_ADMISSION',
      `Patient ${resolvedName} (${patient.mrn}) admitted to ${wardName} / ${bedName}.`
    );
    await refreshTriageData();
    showToast(`${resolvedName} admitted to ${wardName} (${bedName})`);
    setActiveTab('caseload');
    window.dispatchEvent(new Event('storage'));
  };
  // Authorize Direct E-Rx for Inpatients
  const handleAuthorizeInpatientRx = (e) => {
    e.preventDefault();
    if (!inpatientRxTarget || !inpatientMedName.trim()) return;
    const patientMrn = inpatientRxTarget.mrn;
    const patientName = inpatientRxTarget.name || inpatientRxTarget.patientName || 'Inpatient';
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const newRxItem = {
      id: `RX-${Date.now().toString().slice(-5)}`,
      admissionId: inpatientRxTarget.admissionId ?? null,
      patientMrn,
      mrn: patientMrn,
      patientName,
      medication: inpatientMedName.trim(),
      dosage: inpatientDosage,
      timing: [inpatientTiming],
      meal: 'With Meals',
      duration: inpatientDuration,
      frequency: 'Once Daily',
      prescribedBy: doctorName,
      doctorName: doctorName,
      prescribedDate: todayLabel,
      date: todayLabel,
      status: 'active',
      takenToday: false,
    };
    const existingGlobal = readLocal('hospital_prescriptions', []);
    localStorage.setItem('hospital_prescriptions', JSON.stringify([newRxItem, ...existingGlobal]));
    const updatedCaseload = myCaseload.map((p) => {
      if (p.mrn === patientMrn) {
        const currentRxList = Array.isArray(p.prescriptions) ? p.prescriptions : [];
        return { ...p, prescriptions: [...currentRxList, newRxItem] };
      }
      return p;
    });
    setMyCaseload(updatedCaseload);
    logAuditEvent(
      'INPATIENT_PRESCRIPTION_ADDED',
      `Prescription authorized for ${patientName} (${patientMrn}): ${newRxItem.medication} ${newRxItem.dosage}`
    );
    showToast(`Prescription saved for ${patientName}`);
    window.dispatchEvent(new Event('storage'));
    setInpatientRxTarget(null);
  };
  // Discharge Inpatient & Free Bed (backend first)
  const handleConfirmDischarge = async () => {
    if (!dischargeTarget || isDischarging) return;
    setDischargeError('');
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const pName = dischargeTarget.name || dischargeTarget.patientName || 'Inpatient';
    if (!dischargeTarget.bedId) {
      setDischargeError('Discharge not saved. This patient has no bed id.');
      return;
    }
    setIsDischarging(true);
    try {
      await opsService.releaseBed(dischargeTarget.bedId);
    } catch (err) {
      setDischargeError(`Discharge not saved. ${getAdmitErrorText(err)}`);
      setIsDischarging(false);
      return;
    }
    // Backend released the bed. Now update local mirrors.
    const patientAdmissions = readLocal('hospital_patient_admissions', {});
    if (patientAdmissions[dischargeTarget.mrn]) {
      patientAdmissions[dischargeTarget.mrn].status = 'Discharged & Recovered';
      patientAdmissions[dischargeTarget.mrn].dischargedAt = now;
      localStorage.setItem('hospital_patient_admissions', JSON.stringify(patientAdmissions));
    }
    logAuditEvent(
      'BED_RELEASED_DISCHARGE',
      `Patient ${pName} (${dischargeTarget.mrn}) discharged from ${dischargeTarget.wardName || 'Ward'} (${dischargeTarget.bed || 'Bed'}). Status: ${dischargeDisposition}`
    );
    const updatedRecovered = [
      {
        id: dischargeTarget.id,
        mrn: dischargeTarget.mrn,
        name: pName,
        diagnosis: dischargeTarget.complaint,
        careType: dischargeTarget.careType || 'Inpatient',
        dischargeTime: now,
        outcome: dischargeDisposition,
      },
      ...recoveredArchive,
    ];
    setRecoveredArchive(updatedRecovered);
    const freedBed = dischargeTarget.bed;
    setIsDischarging(false);
    setDischargeTarget(null);
    setDischargeNotes('');
    await refreshTriageData();
    showToast(`${pName} discharged. Bed ${freedBed} is now Available.`);
    window.dispatchEvent(new Event('storage'));
  };
  // Computed Values
  const highRiskCount = incomingQueue.filter((p) => p.risk === 'HIGH').length;
  const medRiskCount = incomingQueue.filter((p) => p.risk === 'MEDIUM').length;
  const lowRiskCount = incomingQueue.filter((p) => p.risk === 'LOW').length;
  const totalInQueue = highRiskCount + medRiskCount + lowRiskCount || 1;
  const pctHigh = Math.round((highRiskCount / totalInQueue) * 100);
  const pctMed = Math.round((medRiskCount / totalInQueue) * 100);
  const pctLow = Math.round((lowRiskCount / totalInQueue) * 100);
  // Search and risk filter
  const query = searchQuery.toLowerCase().trim();
  const filteredQueue = incomingQueue.filter((p) => {
    const matchesRisk = riskFilter === 'ALL' || p.risk === riskFilter;
    const pName = (p.name || p.patientName || '').toLowerCase();
    const pMrn = (p.mrn || '').toLowerCase();
    const pComplaint = (p.complaint || '').toLowerCase();
    return matchesRisk && (pName.includes(query) || pMrn.includes(query) || pComplaint.includes(query));
  });
  const filteredCaseload = myCaseload.filter((p) => {
    const pName = (p.name || p.patientName || '').toLowerCase();
    const pMrn = (p.mrn || '').toLowerCase();
    const pBed = (p.bed || '').toLowerCase();
    const pWard = (p.wardName || '').toLowerCase();
    return pName.includes(query) || pMrn.includes(query) || pBed.includes(query) || pWard.includes(query);
  });
  const filteredRecovered = recoveredArchive.filter((p) => {
    const pName = (p.name || p.patientName || '').toLowerCase();
    const pMrn = (p.mrn || '').toLowerCase();
    const pDiag = (p.diagnosis || '').toLowerCase();
    return pName.includes(query) || pMrn.includes(query) || pDiag.includes(query);
  });
  // Prepare initial SOAP notes when launching AdmitToWardPanel from Triage
  const getAdmitInitialData = (patient) => {
    if (!patient) return {};
    const v = patient.vitals || {};
    const vitalsList = [
      v.hr && v.hr !== '—' ? `HR: ${v.hr} bpm` : null,
      v.bp && v.bp !== '—' ? `BP: ${v.bp} mmHg` : null,
      v.spo2 && v.spo2 !== '—' ? `SpO2: ${v.spo2}%` : null,
      v.temp && v.temp !== '—' ? `Temp: ${v.temp}` : null,
    ].filter(Boolean);
    return {
      diagnosis: patient.complaint || 'Acute condition requiring admission',
      subjective: `Patient presented to Emergency Triage with: ${patient.complaint || 'Acute symptoms'}. ${patient.clinicalNote || ''}`.trim(),
      objective: vitalsList.length > 0 ? `Triage Vitals: ${vitalsList.join(', ')}` : 'Recorded triage vitals stable.',
      plan: 'Inpatient admission for acute clinical stabilization, diagnostic workup, and monitoring.',
    };
  };
  return (
    <div className="flex-1 flex flex-col min-w-0 font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-800 space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div className="pointer-events-auto bg-[#0c1a30] text-white px-5 py-3 rounded-2xl shadow-2xl border border-white/20 flex items-center gap-3 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
            <span>{toast}</span>
          </div>
        </div>
      )}
      {/* Page Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600">
            Emergency Care & Inpatient Ward Management
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Emergency Triage & Active Ward Inpatients
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            Attending Physician: <strong className="text-slate-800 font-bold">{doctorName}</strong> (<span className="tabular-nums font-bold">{doctorStaffId}</span>) • Live Ward Bed Allocation
          </p>
        </div>
        <div className="flex items-center gap-3 self-start md:self-auto">
          <button
            onClick={refreshTriageData}
            disabled={isSyncing}
            className="px-4 py-2.5 bg-white border border-slate-200/90 rounded-2xl text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RotateCw className={`w-4 h-4 text-slate-500 ${isSyncing ? 'animate-spin text-rose-600' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Refresh Beds & Queue'}</span>
          </button>
          <span className="text-xs text-slate-400 font-medium">
            Updated: <span className="text-slate-700 font-bold tabular-nums">{lastSyncTime}</span>
          </span>
        </div>
      </div>
      {/* KPI STAT CARDS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ER Triage Queue</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">{incomingQueue.length}</span>
            <span className="text-xs font-semibold text-slate-500">Patients</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Awaiting Bed or Consult</p>
        </div>
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm ring-1 ring-red-500/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-red-600">Active Inpatients</span>
            <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-red-600 tabular-nums">{myCaseload.length}</span>
            <span className="text-xs font-semibold text-slate-500">Admitted</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5 font-medium">Occupying Ward Beds</p>
        </div>
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">High Acuity (ESI 1-2)</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">{highRiskCount}</span>
            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">Urgent</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Immediate MD Priority</p>
        </div>
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Discharged Today</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600 tabular-nums">{recoveredArchive.length}</span>
            <span className="text-xs font-semibold text-emerald-600">Recovered</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Beds Released</p>
        </div>
      </div>
      {/* MAIN WORKSPACE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* TRIAGE & CASELOAD TABLES (SPAN 8) */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-sm flex flex-col overflow-hidden">
          {/* Tabs & Search */}
          <div className="p-5 border-b border-slate-100 flex flex-col gap-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center bg-slate-100/90 p-1.5 rounded-2xl text-xs font-bold">
                <button
                  onClick={() => setActiveTab('queue')}
                  className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'queue'
                      ? 'bg-white text-slate-900 shadow-sm font-bold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Activity className="w-4 h-4 text-rose-600" />
                  <span>ER Intake (<span className="tabular-nums font-bold">{incomingQueue.length}</span>)</span>
                </button>
                <button
                  onClick={() => setActiveTab('caseload')}
                  className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'caseload'
                      ? 'bg-white text-slate-900 shadow-sm font-bold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Bed className="w-4 h-4 text-emerald-600" />
                  <span>Ward Inpatients (<span className="tabular-nums font-bold">{myCaseload.length}</span>)</span>
                </button>
                <button
                  onClick={() => setActiveTab('recovered')}
                  className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'recovered'
                      ? 'bg-white text-slate-900 shadow-sm font-bold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  <span>Discharged (<span className="tabular-nums font-bold">{recoveredArchive.length}</span>)</span>
                </button>
              </div>
              {/* Risk filter pills */}
              {activeTab === 'queue' && (
                <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold self-start sm:self-auto">
                  {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((tag) => (
                    <button
                      key={tag}
                      onClick={() => setRiskFilter(tag)}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer text-[11px] ${
                        riskFilter === tag
                          ? 'bg-white text-slate-900 shadow-sm font-bold'
                          : 'text-slate-500 hover:text-slate-900 font-medium'
                      }`}
                    >
                      {tag === 'MEDIUM' ? 'MED' : tag}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Live Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search patient name, MRN, complaint, ward, or bed..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-medium bg-slate-50/70 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:border-rose-600 transition"
              />
            </div>
          </div>
          {/* TAB 1: INCOMING TRIAGE QUEUE */}
          {activeTab === 'queue' && (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-6">Patient & MRN</th>
                    <th className="py-3 px-4 min-w-[280px]">Chief Complaint & Vitals</th>
                    <th className="py-3 px-4 text-center">Triage Level</th>
                    <th className="py-3 px-4 text-center">Wait</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredQueue.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 font-medium">
                        No incoming triage patients in queue matching active filter.
                      </td>
                    </tr>
                  ) : (
                    filteredQueue.map((patient) => {
                      const patientDisplayName = patient.name || patient.patientName || 'Walk-In Patient';
                      const riskBadgeClass =
                        patient.risk === 'HIGH'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : patient.risk === 'MEDIUM'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                      return (
                        <tr
                          key={patient.id || patient.mrn}
                          onClick={() => handleOpenReview(patient)}
                          className="hover:bg-slate-50/80 transition cursor-pointer group"
                        >
                          <td className="py-4 px-6 align-top">
                            <div className="font-extrabold text-slate-900 group-hover:text-rose-600 transition-colors">
                              {patientDisplayName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-1">
                              <span className="font-bold text-slate-700 tabular-nums">{patient.mrn}</span> • <span className="tabular-nums font-semibold">{patient.age ?? '—'}</span> Y/O • {patient.gender || '—'}
                            </div>
                          </td>
                          <td className="py-4 px-4 align-top">
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-slate-800 leading-snug">
                                {patient.complaint}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 tabular-nums">
                                <span>HR: <strong className="font-bold text-slate-700">{patient.vitals?.hr || '—'}</strong></span>
                                <span className="text-slate-300">•</span>
                                <span>SpO2: <strong className="font-bold text-emerald-600">{patient.vitals?.spo2 || '—'}</strong></span>
                                {patient.vitals?.bp && patient.vitals?.bp !== '—' && (
                                  <>
                                    <span className="text-slate-300">•</span>
                                    <span>BP: <strong className="font-bold text-slate-700">{patient.vitals.bp}</strong></span>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 text-center align-top">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tabular-nums ${riskBadgeClass}`}>
                              {patient.esi || 'ESI 3'}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center font-bold text-slate-600 tabular-nums align-top">
                            {patient.wait || '—'}
                          </td>
                          <td className="py-4 px-6 text-right align-top">
                            <button className="px-3.5 py-1.5 bg-slate-100 group-hover:bg-rose-600 group-hover:text-white text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1 ml-auto cursor-pointer shadow-sm">
                              <span>Admit / Consult</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
          {/* TAB 2: WARD INPATIENTS (from database) */}
          {activeTab === 'caseload' && (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-6">Assigned Patient</th>
                    <th className="py-3 px-4">Ward & Bed</th>
                    <th className="py-3 px-4">Prescriptions</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredCaseload.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400 font-medium">
                        No active inpatients currently assigned to your ward caseload.
                      </td>
                    </tr>
                  ) : (
                    filteredCaseload.map((p) => {
                      const patientDisplayName = p.name || p.patientName || 'Inpatient';
                      const hasWardReading = p.vitals && p.vitals.recordedAt;
                      return (
                        <tr key={p.id || p.mrn} className="hover:bg-slate-50/80 transition">
                          <td className="py-4 px-6 align-top">
                            <div className="font-extrabold text-slate-900">{patientDisplayName}</div>
                            <div className="text-[11px] text-slate-500 font-medium mt-1">
                              <span className="font-bold text-slate-700 tabular-nums">{p.mrn}</span> • <span className="tabular-nums font-semibold">{p.age ?? '—'}</span> Y/O ({p.gender || '—'})
                            </div>
                          </td>
                          <td className="py-4 px-4 align-top">
                            <div className="font-bold text-slate-800 flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                              {p.wardName || 'Ward'} • <span className="text-rose-600 font-extrabold tabular-nums">{p.bed}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 font-medium tabular-nums">
                              HR: {p.vitals?.hr || '—'} • BP: {p.vitals?.bp || '—'} • SpO2: {p.vitals?.spo2 && p.vitals.spo2 !== '—' ? `${p.vitals.spo2}%` : '—'} • Temp: {p.vitals?.temp || '—'}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 font-medium">
                              {hasWardReading ? 'Latest ward reading' : 'No ward reading yet'}
                            </div>
                          </td>
                          <td className="py-4 px-4 align-top">
                            {p.prescriptions && p.prescriptions.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 max-w-xs">
                                {p.prescriptions.map((rx, idx) => (
                                  <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                    <Pill className="w-2.5 h-2.5" />
                                    {rx.medication}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic">Hospital Care Protocol</span>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right align-top">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => setVitalsTarget(p)}
                                className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <Activity className="w-3.5 h-3.5 text-blue-600" />
                                <span>Vitals</span>
                              </button>
                              <button
                                onClick={() => setInpatientRxTarget(p)}
                                className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <Pill className="w-3.5 h-3.5 text-purple-600" />
                                <span>Add Rx</span>
                              </button>
                              <button
                                onClick={() => {
                                  setDischargeError('');
                                  setDischargeTarget(p);
                                }}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Discharge</span>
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
          )}
          {/* TAB 3: DISCHARGED & RECOVERED */}
          {activeTab === 'recovered' && (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-6">Patient & MRN</th>
                    <th className="py-3 px-4">Diagnosis</th>
                    <th className="py-3 px-4">Pathway</th>
                    <th className="py-3 px-4 text-center">Discharge Time</th>
                    <th className="py-3 px-6 text-right">Recovery Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredRecovered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 font-medium">
                        No discharge records found today.
                      </td>
                    </tr>
                  ) : (
                    filteredRecovered.map((p) => {
                      const patientDisplayName = p.name || p.patientName || 'Discharged Patient';
                      return (
                        <tr key={p.id || p.mrn} className="hover:bg-slate-50/80 transition">
                          <td className="py-4 px-6 align-top">
                            <div className="font-extrabold text-slate-900">{patientDisplayName}</div>
                            <div className="text-[11px] text-slate-500 font-bold tabular-nums mt-0.5">{p.mrn}</div>
                          </td>
                          <td className="py-4 px-4 font-semibold text-slate-700 align-top">{p.diagnosis}</td>
                          <td className="py-4 px-4 align-top">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                              {p.careType || 'Inpatient'}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center font-bold text-slate-500 tabular-nums align-top">
                            {p.dischargeTime}
                          </td>
                          <td className="py-4 px-6 text-right align-top">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {p.outcome}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
          {/* Table Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>
              Displaying <strong className="text-slate-800 font-extrabold tabular-nums">
                {activeTab === 'queue' ? filteredQueue.length : activeTab === 'caseload' ? filteredCaseload.length : filteredRecovered.length}
              </strong> patients
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Live Ward System Connected
            </span>
          </div>
        </div>
        {/* RIGHT COLUMN (SPAN 4) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Ward Bed Floor Plan */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-rose-600" />
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                  Live Ward Bed Floorplan
                </h3>
              </div>
              <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                Live Occupancy
              </span>
            </div>
            <div className="space-y-4">
              {wards.length === 0 && (
                <p className="text-xs text-slate-400 font-medium text-center py-6">
                  No ward data available. Check that the backend is running, then click Refresh.
                </p>
              )}
              {wards.map((ward) => {
                const beds = ward.beds || [];
                const availableBeds = beds.filter((b) => b.status === 'Available');
                return (
                  <div key={ward.id} className="p-3.5 bg-slate-50/70 rounded-2xl border border-slate-200/70 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <h4 className="font-extrabold text-slate-900 leading-snug">{ward.name}</h4>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {ward.floor} • <span className="tabular-nums font-bold">{formatRupees(ward.tariff)}</span>/day
                        </p>
                      </div>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border tabular-nums ${
                        availableBeds.length > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        {availableBeds.length} Free
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {beds.map((bed) => {
                        const isOccupied = bed.status === 'Occupied';
                        return (
                          <div
                            key={bed.id}
                            title={isOccupied ? `Occupied by: ${bed.patient || 'Patient'}` : 'Bed Available for Admission'}
                            className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between min-w-0 ${
                              isOccupied
                                ? 'bg-rose-50/70 border-rose-200/90'
                                : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-slate-800 tracking-tight tabular-nums">
                                {bed.name}
                              </span>
                              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isOccupied ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                            </div>
                            <span className={`text-[11px] font-medium truncate mt-1 ${isOccupied ? 'text-rose-700 font-bold' : 'text-emerald-600 font-semibold'}`}>
                              {isOccupied ? (bed.patient ? bed.patient.split(' ')[0] : 'Occupied') : 'Available'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Acuity Distribution Chart */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider mb-1">
              Triage Acuity Distribution
            </h3>
            <p className="text-[11px] text-slate-400 mb-4 font-medium">Patient risk breakdown across active ESI levels.</p>
            <div className="relative flex items-center justify-center h-40">
              <canvas ref={chartRef}></canvas>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center tabular-nums">
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 block uppercase">High</span>
                <span className="text-base font-extrabold text-rose-600 tabular-nums">{pctHigh}%</span>
              </div>
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 block uppercase">Medium</span>
                <span className="text-base font-extrabold text-amber-500 tabular-nums">{pctMed}%</span>
              </div>
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 block uppercase">Low</span>
                <span className="text-base font-extrabold text-emerald-600 tabular-nums">{pctLow}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* PATHWAY & REVIEW MODAL */}
      {selectedPatient && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-6 bg-[#0c1a30] text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-600 flex items-center justify-center font-extrabold text-white shadow-md text-xs tabular-nums">
                  {selectedPatient.esi || 'ESI 1'}
                </div>
                <div>
                  <h3 className="text-base font-extrabold tracking-tight">{selectedPatient.name || selectedPatient.patientName}</h3>
                  <p className="text-xs text-slate-300 font-medium">
                    MRN: <span className="font-bold text-rose-300 tabular-nums">{selectedPatient.mrn}</span> • <span className="tabular-nums font-semibold">{selectedPatient.age ?? '—'}</span> Y/O • {selectedPatient.gender || '—'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPatient(null)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {/* Vitals */}
              <div>
                <h4 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Patient Vitals at Intake
                </h4>
                <div className="grid grid-cols-4 gap-2.5 text-center">
                  <div className="p-3 bg-slate-50/90 rounded-2xl border border-slate-200/80">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Heart Rate</span>
                    <span className="text-sm font-bold text-slate-800 tabular-nums mt-0.5 block">{selectedPatient.vitals?.hr || '—'}</span>
                  </div>
                  <div className="p-3 bg-slate-50/90 rounded-2xl border border-slate-200/80">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Blood Pressure</span>
                    <span className="text-sm font-bold text-slate-800 tabular-nums mt-0.5 block">{selectedPatient.vitals?.bp || '—'}</span>
                  </div>
                  <div className="p-3 bg-slate-50/90 rounded-2xl border border-slate-200/80">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Oxygen SpO2</span>
                    <span className="text-sm font-bold text-emerald-600 tabular-nums mt-0.5 block">{selectedPatient.vitals?.spo2 || '—'}</span>
                  </div>
                  <div className="p-3 bg-slate-50/90 rounded-2xl border border-slate-200/80">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Temperature</span>
                    <span className="text-sm font-bold text-slate-800 tabular-nums mt-0.5 block">{selectedPatient.vitals?.temp || '—'}</span>
                  </div>
                </div>
              </div>
              {/* Pathway Selector */}
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-2 uppercase tracking-wider">
                  Select Care Pathway
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCarePathway('Inpatient')}
                    className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                      carePathway === 'Inpatient'
                        ? 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${carePathway === 'Inpatient' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      <Bed className="w-4 h-4" />
                    </div>
                    <div>
                      <h5 className="text-xs font-extrabold text-slate-900">Inpatient Ward Admission</h5>
                      <p className="text-[10px] text-slate-500 font-medium">Bed, diagnosis, SOAP, orders & tests in one step</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarePathway('Outpatient')}
                    className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                      carePathway === 'Outpatient'
                        ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${carePathway === 'Outpatient' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      <Stethoscope className="w-4 h-4" />
                    </div>
                    <div>
                      <h5 className="text-xs font-extrabold text-slate-900">Outpatient Consultation</h5>
                      <p className="text-[10px] text-slate-500 font-medium">Direct Prescription & Release</p>
                    </div>
                  </button>
                </div>
              </div>
              {carePathway === 'Inpatient' && (
                <div className="p-4 bg-rose-50/40 rounded-2xl border border-rose-200 text-xs text-slate-700 font-medium">
                  Choose the ward bed, enter the diagnosis and SOAP notes, and add medicines, injections, IV fluids and tests in the admission popup. Confirming there admits the patient and closes this token.
                </div>
              )}
              {/* Outpatient prescription module */}
              {carePathway === 'Outpatient' && (
                <div className="p-4 bg-purple-50/50 rounded-2xl border border-purple-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-purple-900 uppercase tracking-wider">
                      <Pill className="w-4 h-4 text-purple-600" />
                      Doctor Prescriptions
                    </div>
                    <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2.5 py-0.5 rounded-full">
                      Broadcasts to Patient EHR
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
                    <div className="md:col-span-4">
                      <input
                        type="text"
                        placeholder="Medication Name (e.g. Amoxicillin 500mg)"
                        value={rxDrugName}
                        onChange={(e) => setRxDrugName(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-purple-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-purple-400"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={rxDosage}
                        onChange={(e) => setRxDosage(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-purple-200 rounded-xl font-medium focus:outline-none"
                      >
                        <option value="1 Tablet">1 Tablet</option>
                        <option value="2 Tablets">2 Tablets</option>
                        <option value="1 Tab Daily">1 Tab Daily</option>
                        <option value="1 Capsule">1 Cap</option>
                        <option value="5 ml">5 ml Syrup</option>
                        <option value="1 Injection IV">1 IV STAT</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={rxMeal}
                        onChange={(e) => setRxMeal(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-purple-200 rounded-xl font-medium focus:outline-none"
                      >
                        <option value="After Food">After Food</option>
                        <option value="Before Food">Before Food</option>
                        <option value="With Food">With Food</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={rxDuration}
                        onChange={(e) => setRxDuration(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-purple-200 rounded-xl font-medium focus:outline-none"
                      >
                        <option value="3 Days">3 Days</option>
                        <option value="5 Days">5 Days</option>
                        <option value="7 Days">7 Days</option>
                        <option value="14 Days">14 Days</option>
                        <option value="30 Days">30 Days</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddPrescriptionDraft}
                        className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Rx</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-semibold text-purple-900">
                    <span className="text-[11px] text-purple-700 font-bold uppercase">Schedule:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rxTiming.morning}
                        onChange={(e) => setRxTiming({ ...rxTiming, morning: e.target.checked })}
                        className="accent-purple-600"
                      />
                      <span>Morning</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rxTiming.noon}
                        onChange={(e) => setRxTiming({ ...rxTiming, noon: e.target.checked })}
                        className="accent-purple-600"
                      />
                      <span>Afternoon</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rxTiming.night}
                        onChange={(e) => setRxTiming({ ...rxTiming, night: e.target.checked })}
                        className="accent-purple-600"
                      />
                      <span>Night</span>
                    </label>
                  </div>
                  {prescriptionsDraft.length > 0 && (
                    <div className="mt-2 bg-white rounded-xl border border-purple-200 overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-purple-100/60 font-bold text-purple-900 border-b border-purple-200">
                          <tr>
                            <th className="py-2 px-3">Medication</th>
                            <th className="py-2 px-3">Dosage</th>
                            <th className="py-2 px-3">Schedule</th>
                            <th className="py-2 px-3">Instructions</th>
                            <th className="py-2 px-3">Duration</th>
                            <th className="py-2 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-purple-100">
                          {prescriptionsDraft.map((rx) => (
                            <tr key={rx.id}>
                              <td className="py-2 px-3 font-bold text-slate-800">{rx.medication}</td>
                              <td className="py-2 px-3 text-slate-600 tabular-nums">{rx.dosage}</td>
                              <td className="py-2 px-3 font-semibold text-purple-700">{rx.timing.join(', ')}</td>
                              <td className="py-2 px-3 text-slate-600">{rx.meal}</td>
                              <td className="py-2 px-3 text-slate-600 tabular-nums">{rx.duration}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemovePrescriptionDraft(rx.id)}
                                  className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
            {/* Modal Footer */}
            <div className="bg-slate-50 border-t border-slate-100 flex-shrink-0">
              {admitError && (
                <div className="mx-5 mt-5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                  {admitError}
                </div>
              )}
              <div className="p-5 flex items-center justify-between">
                <button
                  onClick={() => setSelectedPatient(null)}
                  disabled={isAdmitting}
                  className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-2xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCommitClinicalAction}
                  disabled={isAdmitting}
                  className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <FileCheck className="w-4 h-4" />
                  <span>
                    {isAdmitting
                      ? 'Saving...'
                      : carePathway === 'Inpatient'
                      ? 'Continue to Ward Admission'
                      : 'Finalize Outpatient Consult & Dispense Rx'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ONE-STEP ADMISSION POPUP (shared with the consultation page) */}
      {admitPanelPatient && (
        <AdmitToWardPanel
          patientMrn={admitPanelPatient.mrn}
          patientName={admitPanelPatient.name || admitPanelPatient.patientName}
          tokenId={admitPanelPatient.tokenId || admitPanelPatient.id}
          tokenNumber={admitPanelPatient.tokenNumber}
          initial={getAdmitInitialData(admitPanelPatient)}
          onAdmitted={handleAdmitted}
          onClose={() => setAdmitPanelPatient(null)}
        />
      )}
      {/* WARD VITALS MODAL (reading linked to the admission) */}
      {vitalsTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 bg-[#0c1a30] text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center shadow-sm">
                  <Activity className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Ward Vitals</h3>
                  <p className="text-xs text-slate-300 font-medium">
                    {vitalsTarget.name || vitalsTarget.patientName} (<span className="tabular-nums font-bold text-blue-200">{vitalsTarget.mrn}</span>) • <span className="tabular-nums font-bold">{vitalsTarget.bed}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVitalsTarget(null)}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <VitalsPanel
                key={`ward-vitals-${vitalsTarget.admissionId}`}
                mrn={vitalsTarget.mrn}
                admissionId={vitalsTarget.admissionId}
                admissionLabel={vitalsTarget.bed}
                onSaved={() => refreshTriageData()}
              />
            </div>
          </div>
        </div>
      )}
      {/* INPATIENT E-PRESCRIPTION MODAL */}
      {inpatientRxTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
            <div className="p-6 bg-[#0c1a30] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-600 flex items-center justify-center font-bold text-white shadow-sm">
                  <Pill className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Authorise Inpatient Prescription</h3>
                  <p className="text-xs text-purple-200 font-medium">
                    {inpatientRxTarget.name || inpatientRxTarget.patientName} (<span className="tabular-nums font-bold">{inpatientRxTarget.mrn}</span>) • <span className="tabular-nums font-bold">{inpatientRxTarget.bed}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInpatientRxTarget(null)}
                className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAuthorizeInpatientRx} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                  Medication Name *
                </label>
                <input
                  type="text"
                  required
                  value={inpatientMedName}
                  onChange={(e) => setInpatientMedName(e.target.value)}
                  placeholder="e.g. Atorvastatin 40mg + Aspirin 81mg"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:border-purple-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Dosage Unit
                  </label>
                  <select
                    value={inpatientDosage}
                    onChange={(e) => setInpatientDosage(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold focus:outline-none focus:border-purple-600"
                  >
                    <option value="1 Tab Daily">1 Tab Daily</option>
                    <option value="1 Tablet (Bid)">1 Tablet (BID)</option>
                    <option value="2 Tablets (Tid)">2 Tablets (TID)</option>
                    <option value="1 Injection IV">1 Injection (IV STAT)</option>
                    <option value="5 ml Oral">5 ml Oral Suspension</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Duration
                  </label>
                  <select
                    value={inpatientDuration}
                    onChange={(e) => setInpatientDuration(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold focus:outline-none focus:border-purple-600"
                  >
                    <option value="3 Days">3 Days</option>
                    <option value="5 Days">5 Days</option>
                    <option value="7 Days">7 Days</option>
                    <option value="14 Days">14 Days</option>
                    <option value="30 Days">30 Days</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                  Administration Schedule & Instructions
                </label>
                <input
                  type="text"
                  value={inpatientTiming}
                  onChange={(e) => setInpatientTiming(e.target.value)}
                  placeholder="e.g. 1 Tab Daily • After Meals (Night)"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium focus:outline-none focus:border-purple-600"
                />
              </div>
              <div className="p-4 -mx-6 -mb-6 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setInpatientRxTarget(null)}
                  className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-2xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Authorize Prescription</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* DISCHARGE MODAL */}
      {dischargeTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
            <div className="p-6 bg-emerald-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center font-bold text-white shadow-sm">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Discharge & Release Bed</h3>
                  <p className="text-xs text-emerald-100 font-medium">
                    {dischargeTarget.name || dischargeTarget.patientName} (<span className="tabular-nums font-bold">{dischargeTarget.mrn}</span>) • <span className="tabular-nums font-bold">{dischargeTarget.bed}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDischargeTarget(null)}
                disabled={isDischarging}
                className="text-emerald-100 hover:text-white p-1.5 rounded-xl hover:bg-emerald-700 transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed font-medium">
                Confirming recovery will discharge this patient and mark bed <strong className="text-slate-900 font-bold tabular-nums">{dischargeTarget.bed}</strong> as <strong className="text-emerald-600 font-bold">Available</strong> in the hospital ward.
              </p>
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                  Discharge Summary
                </label>
                <select
                  value={dischargeDisposition}
                  onChange={(e) => setDischargeDisposition(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold focus:outline-none focus:border-emerald-500"
                >
                  <option value="Full Recovery - Discharged Home">Full Recovery - Discharged Home</option>
                  <option value="Symptom Resolution - Follow-Up in 48h">Symptom Resolution - Follow-Up in 48h</option>
                  <option value="Transferred to Specialty Outpatient Clinic">Transferred to Specialty Outpatient Clinic</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 mb-1.5 uppercase tracking-wider">
                  Physician Discharge Notes
                </label>
                <textarea
                  rows={2}
                  value={dischargeNotes}
                  onChange={(e) => setDischargeNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs focus:outline-none focus:border-emerald-500 font-medium"
                  placeholder="Patient vitals stabilized. Ambulatory with no acute distress..."
                />
              </div>
            </div>
            <div className="bg-slate-50 border-t border-slate-100">
              {dischargeError && (
                <div className="mx-5 mt-5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                  {dischargeError}
                </div>
              )}
              <div className="p-5 flex items-center justify-between">
                <button
                  onClick={() => setDischargeTarget(null)}
                  disabled={isDischarging}
                  className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-2xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDischarge}
                  disabled={isDischarging}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{isDischarging ? 'Releasing...' : 'Confirm & Release Bed'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
