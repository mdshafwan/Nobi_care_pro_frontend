import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { queueService, opsService } from '../../services/api';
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
// Bump TRIAGE_CACHE_VERSION when the data shape changes. Old mock data
// (demo patients, demo wards, demo caseload) is cleared once on first load.
// ---------------------------------------------------------------------------
const TRIAGE_CACHE_VERSION = 'db-v2';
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
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return null;
}

// "ESI-5", "ESI 2", "2" -> number. Defaults to 3 when unknown.
function parseEsi(value) {
  const match = String(value || '').match(/[1-5]/);
  return match ? Number(match[0]) : 3;
}

const CLOSED_QUEUE_STATUSES = ['COMPLETED', 'CANCELLED', 'DISCHARGED'];

// Backend OPD queue row -> triage card shape used by this page
function mapQueueRow(item, idx) {
  const esi = parseEsi(item.priority || item.triage_level || item.triageLevel);
  const name = item.patientName || item.patient_name || item.name || 'Walk-In Patient';
  const mrn = item.mrn || item.patientMrn || item.patient_mrn || `QUEUE-${item.id ?? idx}`;

  return {
    id: item.id ?? `Q-${idx}`,
    mrn,
    name,
    patientName: name,
    age: item.age ?? null,
    gender: item.gender || '—',
    complaint:
      item.chief_complaint || item.chiefComplaint || item.complaint || 'Outpatient consultation',
    risk: esi <= 2 ? 'HIGH' : esi === 3 ? 'MEDIUM' : 'LOW',
    esi: `ESI ${esi}`,
    wait: item.estimated_time || item.estimatedTime || '—',
    vitals: item.vitals || { hr: '—', bp: '—', spo2: '—', temp: '—' },
    clinicalNote: item.clinical_note || item.clinicalNote || 'Patient awaiting physician evaluation.',
  };
}

// Backend bed rows (flat) OR already-grouped ward objects -> ward objects with a `beds` array
function normalizeWards(input) {
  if (!Array.isArray(input) || input.length === 0) return [];

  const alreadyGrouped = input.every((w) => Array.isArray(w?.beds));
  if (alreadyGrouped) {
    return input.map((w) => ({ ...w, beds: w.beds || [] }));
  }

  const groups = new Map();

  input.forEach((row, idx) => {
    const wardName = row.ward_name || row.wardName || row.ward || 'General Ward';

    if (!groups.has(wardName)) {
      groups.set(wardName, {
        id: `W-${groups.size + 1}`,
        name: wardName,
        code: wardName.replace(/\s+/g, '-').toUpperCase().slice(0, 12),
        floor: 'Hospital Ward',
        tariff: Number(row.daily_rate ?? row.dailyRate ?? row.tariff ?? 0),
        type: row.bed_type || row.bedType || wardName,
        beds: [],
      });
    }

    const status = String(row.status || '').toLowerCase() === 'occupied' ? 'Occupied' : 'Available';
    const isOccupied = status === 'Occupied';

    groups.get(wardName).beds.push({
      id: row.id ?? `BED-${idx}`,
      name: row.bed_number || row.bedNumber || row.name || `Bed ${idx + 1}`,
      status,
      patient: isOccupied ? row.current_patient_name || row.currentPatientName || null : null,
      mrn: isOccupied ? row.current_patient_mrn || row.currentPatientMrn || null : null,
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

  // Caseload (local until an admissions list endpoint is wired)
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

  // Intake / Admission Modal State
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [carePathway, setCarePathway] = useState('Inpatient');
  const [selectedWardId, setSelectedWardId] = useState('');
  const [selectedBedName, setSelectedBedName] = useState('');

  // Prescription Authoring in Modal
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

  // Sync state changes to LocalStorage
  useEffect(() => {
    localStorage.setItem('hospital_triage_queue', JSON.stringify(incomingQueue));
  }, [incomingQueue]);

  useEffect(() => {
    localStorage.setItem('hospital_my_caseload', JSON.stringify(myCaseload));
  }, [myCaseload]);

  useEffect(() => {
    localStorage.setItem('hospital_recovered_archive', JSON.stringify(recoveredArchive));
  }, [recoveredArchive]);

  const updateWardMasterStorage = (newWards) => {
    setWards(newWards);
    localStorage.setItem('hospital_ward_master', JSON.stringify(newWards));
    window.dispatchEvent(new Event('storage'));
  };

  // Live backend sync
  const refreshTriageData = useCallback(async () => {
    setIsSyncing(true);
    let backendOk = true;

    try {
      const caseloadNow = readLocal('hospital_my_caseload', []);

      // 1. Live OPD queue
      const queueRes = await callService(() => queueService.getActiveQueue()).catch(() => null);
      const queueRows = unwrapList(queueRes);

      if (queueRows) {
        const admittedMrns = new Set(caseloadNow.map((c) => c.mrn));
        const mapped = queueRows
          .filter((row) => !CLOSED_QUEUE_STATUSES.includes(String(row.status || '').toUpperCase()))
          .map(mapQueueRow)
          .filter((p) => !admittedMrns.has(p.mrn));
        setIncomingQueue(mapped);
      } else {
        backendOk = false;
        setIncomingQueue(readLocal('hospital_triage_queue', []));
      }

      // 2. Live beds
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

      setMyCaseload(caseloadNow);
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      showToast(
        backendOk
          ? 'Live ER Queue & Ward Bed Availability synced'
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

  // Sync Storage across tabs
  useEffect(() => {
    const handleStorage = () => {
      try {
        setWards(normalizeWards(readLocal('hospital_ward_master', [])));
        const savedCaseload = readLocal('hospital_my_caseload', []);
        setMyCaseload(savedCaseload);

        const savedTriage = readLocal('hospital_triage_queue', null);
        if (Array.isArray(savedTriage)) {
          const admittedMrns = new Set(savedCaseload.map((c) => c.mrn));
          setIncomingQueue(savedTriage.filter((p) => !admittedMrns.has(p.mrn)));
        }
      } catch (e) {
        console.error('Error syncing storage', e);
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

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

    const availableWard = wards.find((w) => (w.beds || []).some((b) => b.status === 'Available'));
    if (availableWard) {
      setSelectedWardId(availableWard.id);
      const firstFreeBed = availableWard.beds.find((b) => b.status === 'Available');
      setSelectedBedName(firstFreeBed ? firstFreeBed.name : '');
    } else {
      setSelectedWardId('');
      setSelectedBedName('');
    }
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

  // Commit Intake (Inpatient admission or Outpatient discharge)
  const handleCommitClinicalAction = async () => {
    if (!selectedPatient) return;

    if (carePathway === 'Inpatient' && (!selectedWardId || !selectedBedName)) {
      showToast('Select a ward with a free bed first');
      return;
    }

    const resolvedName = selectedPatient.name || selectedPatient.patientName || 'Registered Patient';
    const currentWard = wards.find((w) => w.id === selectedWardId);
    const wardName = currentWard ? currentWard.name : 'Ward';
    const bedName = selectedBedName;
    const currentTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // 1. Inpatient: update ward occupancy and attempt backend bed assignment
    if (carePathway === 'Inpatient') {
      const updatedWards = wards.map((w) => {
        if (w.id === selectedWardId) {
          const updatedBeds = w.beds.map((b) => {
            if (b.name === bedName) {
              return { ...b, status: 'Occupied', patient: resolvedName, mrn: selectedPatient.mrn };
            }
            return b;
          });
          const occupiedCount = updatedBeds.filter((b) => b.status === 'Occupied').length;
          return { ...w, beds: updatedBeds, occupiedBeds: occupiedCount };
        }
        return w;
      });

      updateWardMasterStorage(updatedWards);

      callService(() =>
        opsService.assignBed({
          patient_mrn: selectedPatient.mrn,
          ward_id: selectedWardId,
          ward_name: wardName,
          bed_number: bedName,
          diagnosis: selectedPatient.complaint,
        })
      ).catch((err) => console.warn('Backend bed assignment logged locally:', err));
    }

    // 2. Persist prescriptions
    const globalPrescriptions = readLocal('hospital_prescriptions', []);
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const newGlobalRx = prescriptionsDraft.map((rx) => ({
      ...rx,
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

    // Record admission
    const patientAdmissions = readLocal('hospital_patient_admissions', {});
    patientAdmissions[selectedPatient.mrn] = {
      patientName: resolvedName,
      age: selectedPatient.age,
      gender: selectedPatient.gender,
      careType: carePathway,
      ward: carePathway === 'Inpatient' ? wardName : 'Outpatient Clinic',
      bed: carePathway === 'Inpatient' ? bedName : 'N/A',
      status: carePathway === 'Inpatient' ? 'Admitted in Ward' : 'Prescribed & Discharged',
      admittedAt: currentTimeStr,
      attendingPhysician: doctorName,
      diagnosis: selectedPatient.complaint,
      vitals: selectedPatient.vitals,
    };
    localStorage.setItem('hospital_patient_admissions', JSON.stringify(patientAdmissions));

    // 3. Audit
    logAuditEvent(
      carePathway === 'Inpatient' ? 'WARD_BED_ADMISSION' : 'OUTPATIENT_CONSULT_RX',
      `Patient ${resolvedName} (${selectedPatient.mrn}) pathway: ${carePathway}. Assigned: ${wardName} / ${bedName || 'N/A'}. Prescriptions: ${prescriptionsDraft.length}`
    );

    // 4. Update queue status in backend
    if (selectedPatient.id) {
      callService(() =>
        queueService.updateQueueStatus(
          selectedPatient.id,
          carePathway === 'Inpatient' ? 'admitted' : 'completed'
        )
      ).catch((e) => console.warn('Queue status backend update non-critical:', e));
    }

    // 5. Remove from triage queue
    const updatedIncoming = incomingQueue.filter(
      (p) => p.id !== selectedPatient.id && p.mrn !== selectedPatient.mrn
    );
    setIncomingQueue(updatedIncoming);
    localStorage.setItem('hospital_triage_queue', JSON.stringify(updatedIncoming));

    // 6. Caseload or discharged archive
    if (carePathway === 'Inpatient') {
      const newInpatientRecord = {
        ...selectedPatient,
        name: resolvedName,
        patientName: resolvedName,
        careType: 'Inpatient',
        wardId: selectedWardId,
        wardName,
        bed: bedName,
        status: 'Admitted in Ward',
        assignedAt: 'Just now',
        prescriptions: prescriptionsDraft,
      };
      const updatedCaseload = [newInpatientRecord, ...myCaseload];
      setMyCaseload(updatedCaseload);
      localStorage.setItem('hospital_my_caseload', JSON.stringify(updatedCaseload));
      showToast(`${resolvedName} admitted to ${wardName} (${bedName})`);
      setTimeout(() => setActiveTab('caseload'), 300);
    } else {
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
      localStorage.setItem('hospital_recovered_archive', JSON.stringify(updatedRecovered));
      showToast(`${resolvedName} consultation complete & prescriptions dispensed`);
      setTimeout(() => setActiveTab('recovered'), 300);
    }

    window.dispatchEvent(new Event('storage'));
    setSelectedPatient(null);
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
    localStorage.setItem('hospital_my_caseload', JSON.stringify(updatedCaseload));

    logAuditEvent(
      'INPATIENT_PRESCRIPTION_ADDED',
      `Prescription authorized for ${patientName} (${patientMrn}): ${newRxItem.medication} ${newRxItem.dosage}`
    );

    showToast(`Prescription saved for ${patientName}`);
    window.dispatchEvent(new Event('storage'));
    setInpatientRxTarget(null);
  };

  // Discharge Inpatient & Free Bed
  const handleConfirmDischarge = async () => {
    if (!dischargeTarget) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const pName = dischargeTarget.name || dischargeTarget.patientName || 'Inpatient';

    // Free the bed in the ward master
    if (dischargeTarget.wardId && dischargeTarget.bed) {
      const updatedWards = wards.map((w) => {
        if (w.id === dischargeTarget.wardId || w.name === dischargeTarget.wardName) {
          const updatedBeds = w.beds.map((b) => {
            if (b.name === dischargeTarget.bed) {
              return { ...b, status: 'Available', patient: null, mrn: null };
            }
            return b;
          });
          const occupiedCount = updatedBeds.filter((b) => b.status === 'Occupied').length;
          return { ...w, beds: updatedBeds, occupiedBeds: occupiedCount };
        }
        return w;
      });

      updateWardMasterStorage(updatedWards);

      // Backend release
      const currentWard = wards.find((w) => w.id === dischargeTarget.wardId);
      const bedObj = currentWard?.beds.find((b) => b.name === dischargeTarget.bed);
      if (bedObj?.id) {
        callService(() => opsService.releaseBed(bedObj.id)).catch((e) =>
          console.warn('Bed release logged locally:', e)
        );
      }
    }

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

    const updatedCaseload = myCaseload.filter(
      (p) => p.id !== dischargeTarget.id && p.mrn !== dischargeTarget.mrn
    );
    setMyCaseload(updatedCaseload);
    localStorage.setItem('hospital_my_caseload', JSON.stringify(updatedCaseload));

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
    localStorage.setItem('hospital_recovered_archive', JSON.stringify(updatedRecovered));

    const freedBed = dischargeTarget.bed;
    setDischargeTarget(null);
    setDischargeNotes('');
    window.dispatchEvent(new Event('storage'));
    showToast(`${pName} discharged. Bed ${freedBed} is now Available.`);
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

  const activeWardObj = wards.find((w) => w.id === selectedWardId);
  const availableBedsInSelectedWard = activeWardObj
    ? (activeWardObj.beds || []).filter((b) => b.status === 'Available')
    : [];

  return (
    <div className="flex-1 flex flex-col min-w-0 font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-800 space-y-6">

      {/* Toast Notification Container */}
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
                                {patient.vitals?.bp && (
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

          {/* TAB 2: MY ASSIGNED CASELOAD */}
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
                              HR: {p.vitals?.hr || '—'} • BP: {p.vitals?.bp || '—'}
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
                                onClick={() => setInpatientRxTarget(p)}
                                className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <Pill className="w-3.5 h-3.5 text-purple-600" />
                                <span>Add Rx</span>
                              </button>
                              <button
                                onClick={() => setDischargeTarget(p)}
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
                        <p className="text-[10px] text-slate-400 font-medium">{ward.floor} • <span className="tabular-nums font-bold">${ward.tariff}</span>/day</p>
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

      {/* INTAKE, BED ALLOCATION & PRESCRIPTION MODAL */}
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
                      <p className="text-[10px] text-slate-500 font-medium">Allocate Ward Bed & Inpatient Care</p>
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

              {/* Inpatient Bed Selection */}
              {carePathway === 'Inpatient' && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                    <Building className="w-4 h-4 text-rose-600" />
                    Select Destination Ward & Bed
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 mb-1 uppercase tracking-wider">
                        Destination Ward
                      </label>
                      <select
                        value={selectedWardId}
                        onChange={(e) => {
                          const wId = e.target.value;
                          setSelectedWardId(wId);
                          const w = wards.find((ward) => ward.id === wId);
                          const free = (w?.beds || []).find((b) => b.status === 'Available');
                          setSelectedBedName(free ? free.name : '');
                        }}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold focus:outline-none focus:border-rose-600"
                      >
                        {wards.length === 0 && <option value="">No wards loaded</option>}
                        {wards.map((w) => {
                          const freeCount = (w.beds || []).filter((b) => b.status === 'Available').length;
                          return (
                            <option key={w.id} value={w.id}>
                              {w.name} ({freeCount} beds free)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 mb-1 uppercase tracking-wider">
                        Available Bed
                      </label>
                      <select
                        value={selectedBedName}
                        onChange={(e) => setSelectedBedName(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold focus:outline-none focus:border-rose-600 tabular-nums"
                      >
                        {availableBedsInSelectedWard.length === 0 ? (
                          <option value="">No beds currently available in this ward</option>
                        ) : (
                          availableBedsInSelectedWard.map((bed) => (
                            <option key={bed.id} value={bed.name}>
                              {bed.name} (Ready for Admission)
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Prescription Module */}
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
            </div>

            {/* Modal Footer */}
            <div className="p-5 bg-slate-50 border-t border-slate-100 flex items-center justify-between flex-shrink-0">
              <button
                onClick={() => setSelectedPatient(null)}
                className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-2xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleCommitClinicalAction}
                className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                <FileCheck className="w-4 h-4" />
                <span>
                  {carePathway === 'Inpatient' ? 'Confirm Inpatient Bed Admission' : 'Finalize Outpatient Consult & Dispense Rx'}
                </span>
              </button>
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
                className="text-emerald-100 hover:text-white p-1.5 rounded-xl hover:bg-emerald-700 transition cursor-pointer"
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
            <div className="p-5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => setDischargeTarget(null)}
                className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-2xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDischarge}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Release Bed</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
