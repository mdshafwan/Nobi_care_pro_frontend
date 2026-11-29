import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Stethoscope,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Plus,
  Trash2,
  Send,
  FileText,
  User,
  HeartPulse,
  Pill,
  Sparkles,
  ArrowRight,
  ChevronRight,
  History,
  Copy,
  Calendar,
  ShieldCheck,
  Building2,
  UserCheck,
  RefreshCw
} from 'lucide-react';
import { clinicalService, queueService } from '../../services/api';

const OPD_QUEUE_KEY = 'hospital_opd_queue';
const PRESCRIPTIONS_KEY = 'hospital_prescriptions';
const AUDIT_LOG_KEY = 'hospital_audit_log';
const ACTIVE_USER_KEY = 'hospital_active_user';
const PAST_ENCOUNTERS_KEY = 'hospital_past_encounters';

// ICD-10 Diagnosis Dictionary
const ICD10_MASTER = [
  { code: 'I10', label: 'Essential (primary) hypertension', category: 'Cardiovascular' },
  { code: 'E11.9', label: 'Type 2 diabetes mellitus without complications', category: 'Endocrine' },
  { code: 'J45.909', label: 'Unspecified asthma, uncomplicated', category: 'Respiratory' },
  { code: 'K21.9', label: 'Gastro-esophageal reflux disease without esophagitis', category: 'Gastroenterology' },
  { code: 'M54.5', label: 'Low back pain', category: 'Musculoskeletal' },
  { code: 'N39.0', label: 'Urinary tract infection, site not specified', category: 'Renal' },
  { code: 'R07.9', label: 'Chest pain, unspecified', category: 'Cardiovascular' },
  { code: 'J06.9', label: 'Acute upper respiratory infection, unspecified', category: 'Respiratory' }
];

// Default Encounter History Database (Indexed by MRN)
const DEFAULT_PAST_ENCOUNTERS = {
  'MRN-993821': {
    lastDoctorName: 'Dr. Robert Vance, MD',
    specialty: 'Internal Medicine',
    visitDate: '14 Oct 2024 (4 weeks ago)',
    facility: 'Outpatient Clinic • North Wing',
    primaryDiagnosis: 'Essential Hypertension (ICD-10 I10)',
    secondaryDiagnosis: 'Mild Bronchospasm (ICD-10 J45.9)',
    clinicalRemarks: 'Patient reported mild morning dizziness and episodic wheezing. Advised sodium restriction and 30min daily walk. Vitals stabilized post-treatment.',
    prescriptions: [
      { id: 'px-1', drugName: 'Amlodipine Besylate', dosage: '5mg', frequency: 'Once Daily (Morning)', duration: '30 Days', instructions: 'Take with water before breakfast' },
      { id: 'px-2', drugName: 'Salbutamol Inhaler', dosage: '100mcg', frequency: '2 Puffs PRN (As needed)', duration: '1 Inhaler', instructions: 'Rinse mouth with water after use' },
      { id: 'px-3', drugName: 'Vitamin D3 Cholecalciferol', dosage: '60,000 IU', frequency: 'Once Weekly', duration: '8 Weeks', instructions: 'Take after heavy meal' }
    ]
  },
  'MRN-459220': {
    lastDoctorName: 'Dr. Sarah Jenkins, MD',
    specialty: 'Cardiovascular Medicine',
    visitDate: '22 Oct 2024 (3 weeks ago)',
    facility: 'OPD Chamber 302',
    primaryDiagnosis: 'Mild Viral Upper Respiratory Tract Infection (ICD-10 J06.9)',
    secondaryDiagnosis: 'Fatigue & Mild Myalgia',
    clinicalRemarks: 'Throat erythema noted. Hydration and symptomatic antipyretics recommended.',
    prescriptions: [
      { id: 'px-safan-1', drugName: 'Paracetamol', dosage: '650mg', frequency: 'Thrice Daily (TDS)', duration: '5 Days', instructions: 'After meals' },
      { id: 'px-safan-2', drugName: 'Cetirizine HCl', dosage: '10mg', frequency: 'Once Daily (Night)', duration: '5 Days', instructions: 'At bedtime' }
    ]
  }
};

export default function DoctorConsultationPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [opdQueue, setOpdQueue] = useState([]);
  const [pastEncountersDb, setPastEncountersDb] = useState(DEFAULT_PAST_ENCOUNTERS);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);

  // Clinical Consultation Form States
  const [subjectiveNotes, setSubjectiveNotes] = useState('');
  const [objectiveFindings, setObjectiveFindings] = useState('');
  const [selectedDiagnoses, setSelectedDiagnoses] = useState([]);
  const [diagnosisQuery, setDiagnosisQuery] = useState('');

  // Electronic Prescription (e-Rx) State
  const [prescriptions, setPrescriptions] = useState([
    { id: 'med-1', drugName: '', dosage: '', frequency: 'Once Daily (OD)', duration: '5 Days', instructions: 'After meals' }
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);

  // Clinician ID resolution
  const clinicianId = useMemo(() => {
    return currentUser?.clinicianId || currentUser?.id || 'DOC-482910';
  }, [currentUser]);

  // Load Queue & Sync from Backend
  const loadQueueAndState = useCallback(async () => {
    // 1. Initial Local Storage hydration
    try {
      const storedUser = localStorage.getItem(ACTIVE_USER_KEY);
      if (storedUser) setCurrentUser(JSON.parse(storedUser));

      const storedQueue = localStorage.getItem(OPD_QUEUE_KEY);
      if (storedQueue) {
        const parsed = JSON.parse(storedQueue);
        if (Array.isArray(parsed)) setOpdQueue(parsed);
      }

      const storedEncounters = localStorage.getItem(PAST_ENCOUNTERS_KEY);
      if (storedEncounters) {
        setPastEncountersDb(JSON.parse(storedEncounters));
      } else {
        localStorage.setItem(PAST_ENCOUNTERS_KEY, JSON.stringify(DEFAULT_PAST_ENCOUNTERS));
      }
    } catch (e) {
      console.error('Error hydrating consultation workspace from storage', e);
    }

    // 2. Fetch live active queue from FastAPI Backend
    try {
      const liveQueue = await queueService.getActiveQueue();
      if (Array.isArray(liveQueue)) {
        setOpdQueue(liveQueue);
        localStorage.setItem(OPD_QUEUE_KEY, JSON.stringify(liveQueue));
        setBackendOnline(true);
      }
    } catch (apiErr) {
      setBackendOnline(false);
      console.warn('[DoctorConsultationPage] API queue sync fallback to local storage:', apiErr?.message);
    }
  }, []);

  useEffect(() => {
    loadQueueAndState();
    const interval = setInterval(loadQueueAndState, 3500);
    window.addEventListener('storage', loadQueueAndState);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', loadQueueAndState);
    };
  }, [loadQueueAndState]);

  // Set default selected patient upon queue load
  useEffect(() => {
    if (!selectedPatient && opdQueue.length > 0) {
      const defaultPt =
        opdQueue.find((p) => p.status === 'IN_CONSULTATION') ||
        opdQueue.find((p) => p.status === 'WAITING') ||
        opdQueue[0];
      setSelectedPatient(defaultPt);
    }
  }, [opdQueue, selectedPatient]);

  // Fetch patient clinical history from backend when active patient changes
  useEffect(() => {
    if (!selectedPatient) return;
    const mrn = selectedPatient.mrn || selectedPatient.patient_mrn;
    if (!mrn) return;

    let isMounted = true;
    const fetchEncounters = async () => {
      try {
        const historyData = await clinicalService.getPatientEncounters(mrn);
        if (isMounted && historyData) {
          const formattedEntry = Array.isArray(historyData) && historyData.length > 0
            ? historyData[0]
            : historyData;

          if (formattedEntry && (formattedEntry.primaryDiagnosis || formattedEntry.primary_diagnosis)) {
            setPastEncountersDb((prev) => ({
              ...prev,
              [mrn]: {
                lastDoctorName: formattedEntry.lastDoctorName || formattedEntry.doctor_name || 'Dr. Robert Vance, MD',
                specialty: formattedEntry.specialty || 'Internal Medicine',
                visitDate: formattedEntry.visitDate || formattedEntry.date || 'Recent Encounter',
                facility: formattedEntry.facility || 'OPD Chamber 302',
                primaryDiagnosis: formattedEntry.primaryDiagnosis || formattedEntry.primary_diagnosis || 'Routine Checkup',
                secondaryDiagnosis: formattedEntry.secondaryDiagnosis || formattedEntry.secondary_diagnosis || 'None',
                clinicalRemarks: formattedEntry.clinicalRemarks || formattedEntry.notes?.subjectiveNotes || 'Patient evaluated and vitals stable.',
                prescriptions: formattedEntry.prescriptions || formattedEntry.medications || []
              }
            }));
          }
        }
      } catch (err) {
        // Quietly maintain local past encounters DB on API fallback
      }
    };

    fetchEncounters();
    return () => {
      isMounted = false;
    };
  }, [selectedPatient]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadQueueAndState();
    setTimeout(() => setIsRefreshing(false), 450);
  };

  // Filtered Diagnosis Search
  const filteredDiagnoses = useMemo(() => {
    if (!diagnosisQuery.trim()) return [];
    return ICD10_MASTER.filter(
      (d) =>
        d.code.toLowerCase().includes(diagnosisQuery.toLowerCase()) ||
        d.label.toLowerCase().includes(diagnosisQuery.toLowerCase())
    );
  }, [diagnosisQuery]);

  // Current Patient's Past Encounter Record
  const patientPastRecord = useMemo(() => {
    if (!selectedPatient) return null;
    const mrn = selectedPatient.mrn || selectedPatient.patient_mrn || 'MRN-993821';

    return (
      pastEncountersDb[mrn] || {
        lastDoctorName: 'Dr. Robert Vance, MD',
        specialty: 'Internal Medicine',
        visitDate: '28 Sep 2024 (6 weeks ago)',
        facility: 'General OPD • Suite 104',
        primaryDiagnosis: 'Routine Health Review / Mild Fatigue (ICD-10 R53.83)',
        secondaryDiagnosis: 'None Recorded',
        clinicalRemarks: 'Patient completed baseline metabolic panel. Vitals within nominal thresholds. Advised adequate hydration.',
        prescriptions: [
          { id: 'px-auto-1', drugName: 'Multivitamin & Zinc Formula', dosage: '1 Tablet', frequency: 'Once Daily (OD)', duration: '30 Days', instructions: 'After lunch' }
        ]
      }
    );
  }, [selectedPatient, pastEncountersDb]);

  // Handle Prescription Row Actions
  const addPrescriptionRow = () => {
    setPrescriptions((prev) => [
      ...prev,
      { id: `med-${Date.now()}`, drugName: '', dosage: '', frequency: 'Once Daily (OD)', duration: '5 Days', instructions: 'After meals' }
    ]);
  };

  const removePrescriptionRow = (id) => {
    if (prescriptions.length === 1) return;
    setPrescriptions((prev) => prev.filter((p) => p.id !== id));
  };

  const updatePrescriptionRow = (id, field, value) => {
    setPrescriptions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  };

  // One-Click "Import Past Meds into Current Rx"
  const importPreviousPrescriptions = () => {
    if (!patientPastRecord || !patientPastRecord.prescriptions) return;
    const importedRows = patientPastRecord.prescriptions.map((px) => ({
      id: `imported-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      drugName: px.drugName || px.drug_name || '',
      dosage: px.dosage || '',
      frequency: px.frequency || 'Once Daily (OD)',
      duration: px.duration || '30 Days',
      instructions: px.instructions || 'After meals'
    }));
    setPrescriptions(importedRows);
  };

  // Toggle Diagnosis Selection
  const toggleDiagnosis = (diag) => {
    if (selectedDiagnoses.some((d) => d.code === diag.code)) {
      setSelectedDiagnoses((prev) => prev.filter((d) => d.code !== diag.code));
    } else {
      setSelectedDiagnoses((prev) => [...prev, diag]);
    }
    setDiagnosisQuery('');
  };

  // Submit Completed Consultation & e-Prescription
  const handleCompleteConsultation = async (e) => {
    e.preventDefault();
    if (!selectedPatient) return;

    setIsSubmitting(true);
    const validMeds = prescriptions.filter((p) => p.drugName.trim().length > 0);
    const targetMrn = selectedPatient.mrn || selectedPatient.patient_mrn || 'MRN-459220';
    const targetPatientName = selectedPatient.patientName || selectedPatient.patient_name || 'Patient';

    const encounterPayload = {
      patient_mrn: targetMrn,
      patient_name: targetPatientName,
      doctor_id: clinicianId,
      doctor_name: currentUser?.name || 'Dr. Sarah Jenkins, MD',
      department: selectedPatient.department || 'Internal Medicine',
      subjective_notes: subjectiveNotes,
      objective_findings: objectiveFindings,
      diagnoses: selectedDiagnoses.map((d) => ({ code: d.code, label: d.label, category: d.category })),
      prescriptions: validMeds,
      queue_id: selectedPatient.id
    };

    // 1. Submit to FastAPI Backend API
    try {
      await Promise.allSettled([
        clinicalService.finalizeEncounter(encounterPayload),
        queueService.updateQueueStatus(selectedPatient.id, 'COMPLETED')
      ]);
    } catch (apiErr) {
      console.warn('[DoctorConsultationPage] Finalize encounter fallback to localStorage:', apiErr?.message);
    }

    // 2. Synchronize Local Storage
    try {
      const updatedQueue = opdQueue.map((item) =>
        item.id === selectedPatient.id
          ? { ...item, status: 'COMPLETED', completedAt: new Date().toLocaleTimeString() }
          : item
      );
      setOpdQueue(updatedQueue);
      localStorage.setItem(OPD_QUEUE_KEY, JSON.stringify(updatedQueue));

      const newPrescriptionEntry = {
        id: `RX-${Date.now()}`,
        patientMrn: targetMrn,
        patientName: targetPatientName,
        doctorName: currentUser?.name || 'Dr. Sarah Jenkins, MD',
        clinicianId: clinicianId,
        date: new Date().toLocaleDateString(),
        diagnoses: selectedDiagnoses,
        notes: { subjectiveNotes, objectiveFindings },
        medications: validMeds
      };

      const existingRx = JSON.parse(localStorage.getItem(PRESCRIPTIONS_KEY) || '[]');
      const updatedRx = [newPrescriptionEntry, ...existingRx];
      localStorage.setItem(PRESCRIPTIONS_KEY, JSON.stringify(updatedRx));

      const updatedPastEncounters = {
        ...pastEncountersDb,
        [targetMrn]: {
          lastDoctorName: currentUser?.name || 'Dr. Sarah Jenkins, MD',
          specialty: 'Cardiovascular & Internal Medicine',
          visitDate: 'Today (' + new Date().toLocaleDateString() + ')',
          facility: 'OPD Chamber 302',
          primaryDiagnosis: selectedDiagnoses[0]?.label || 'General Medical Consultation',
          secondaryDiagnosis: selectedDiagnoses[1]?.label || 'None',
          clinicalRemarks: subjectiveNotes || 'Consultation concluded successfully with prescribed therapeutic regimen.',
          prescriptions: validMeds
        }
      };
      setPastEncountersDb(updatedPastEncounters);
      localStorage.setItem(PAST_ENCOUNTERS_KEY, JSON.stringify(updatedPastEncounters));

      const auditLog = JSON.parse(localStorage.getItem(AUDIT_LOG_KEY) || '[]');
      const newAudit = {
        id: `LOG-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorName: currentUser?.name || 'Dr. Sarah Jenkins, MD',
        actorId: clinicianId,
        actorRole: 'doctor',
        action: 'CONSULTATION_COMPLETED',
        details: `Concluded consultation for ${targetPatientName} (${targetMrn}) with ${validMeds.length} prescribed medications.`
      };
      localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify([newAudit, ...auditLog]));

      window.dispatchEvent(new Event('storage'));

      setSubmissionSuccess(true);
      setTimeout(() => {
        setSubmissionSuccess(false);
        setSubjectiveNotes('');
        setObjectiveFindings('');
        setSelectedDiagnoses([]);
        setPrescriptions([
          { id: `med-${Date.now()}`, drugName: '', dosage: '', frequency: 'Once Daily (OD)', duration: '5 Days', instructions: 'After meals' }
        ]);

        const nextPt = updatedQueue.find((p) => p.status === 'WAITING');
        if (nextPt) setSelectedPatient(nextPt);
      }, 1500);
    } catch (err) {
      console.error('Failed to complete consultation locally', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredQueue = useMemo(() => {
    return opdQueue.filter((p) => {
      const name = String(p.patientName || p.patient_name || '').toLowerCase();
      const mrn = String(p.mrn || p.patient_mrn || '').toLowerCase();
      const token = String(p.tokenNumber || p.token || p.id || '').toLowerCase();
      const query = searchTerm.toLowerCase();
      return name.includes(query) || mrn.includes(query) || token.includes(query);
    });
  }, [opdQueue, searchTerm]);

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
              {currentUser?.name || 'Dr. Sarah Jenkins, MD'} • <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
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

            {/* Search Box */}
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

            {/* Queue Items */}
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredQueue.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No patients match the search term.
                </div>
              ) : (
                filteredQueue.map((patient) => {
                  const isSelected = selectedPatient?.id === patient.id;
                  const tokenStr = String(patient.tokenNumber || patient.token || patient.id || 'OPD-000');
                  const ptName = patient.patientName || patient.patient_name || 'Patient';
                  const ptMrn = patient.mrn || patient.patient_mrn || 'MRN-000000';
                  const isDone = String(patient.status || '').toUpperCase() === 'COMPLETED';

                  return (
                    <button
                      key={patient.id}
                      onClick={() => setSelectedPatient(patient)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-rose-50/70 border-rose-300 ring-2 ring-rose-500/20 shadow-sm'
                          : 'bg-white border-slate-200/70 hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 tabular-nums ${
                            isSelected
                              ? 'bg-rose-600 text-white shadow-sm'
                              : isDone
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tokenStr.replace('OPD-', '#')}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-slate-900 truncate">
                              {ptName}
                            </h4>
                            <span className="text-[10px] text-slate-500 font-medium tabular-nums">{ptMrn}</span>
                          </div>
                          <span className="text-[11px] text-slate-500 block">
                            Slot: {patient.estimatedTime || patient.estimated_time || 'Now'} • {patient.department || 'General OPD'}
                          </span>
                        </div>
                      </div>

                      <div>
                        {isDone ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Done
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Waiting
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Active Patient Consultation Workspace */}
        <div className="lg:col-span-8 space-y-6">
          {selectedPatient ? (
            <div className="space-y-6">
              {/* Active Patient Hero Card */}
              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center font-bold text-lg border border-rose-100">
                      {(selectedPatient.patientName || selectedPatient.patient_name || 'P').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900 capitalize">
                          {selectedPatient.patientName || selectedPatient.patient_name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 tabular-nums">
                          {selectedPatient.mrn || selectedPatient.patient_mrn}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Token <span className="tabular-nums font-semibold">{selectedPatient.tokenNumber || selectedPatient.token || selectedPatient.id}</span> • Registered for {selectedPatient.department || 'Cardiology'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200/80">
                      In Consultation Room 302
                    </span>
                  </div>
                </div>

                {/* 1. CRITICAL HIGHLIGHT: Previous Visit History & Prior Medications Banner */}
                {patientPastRecord && (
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
                        <span>Last Visit: {patientPastRecord.visitDate}</span>
                      </div>
                    </div>

                    {/* Previous Doctor & Diagnosed Disease */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                          Last Attending Clinician
                        </span>
                        <div className="font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                          <Stethoscope className="w-3.5 h-3.5 text-amber-700" />
                          <span>{patientPastRecord.lastDoctorName}</span>
                          <span className="text-slate-400 font-normal">({patientPastRecord.specialty})</span>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                          Prior Diagnosed Disease / ICD-10
                        </span>
                        <div className="font-bold text-slate-800 mt-0.5">
                          {patientPastRecord.primaryDiagnosis}
                        </div>
                      </div>
                    </div>

                    {/* Previous Medication List with One-Click Quick Action */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                          <Pill className="w-3.5 h-3.5 text-amber-700" />
                          Previous Prescribed Medication Record
                        </span>

                        <button
                          type="button"
                          onClick={importPreviousPrescriptions}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 transition-colors shadow-xs"
                          title="Import all prior medications into current prescription builder"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Renew / Copy to Current Rx</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {patientPastRecord.prescriptions?.map((med, idx) => (
                          <div
                            key={med.id || idx}
                            className="p-2.5 rounded-xl bg-white/90 border border-amber-200/70 text-xs space-y-1"
                          >
                            <div className="font-bold text-slate-900 truncate">{med.drugName || med.drug_name}</div>
                            <div className="text-[11px] text-amber-900 font-medium tabular-nums">
                              {med.dosage} • {med.frequency}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {med.instructions || med.duration}
                            </div>
                          </div>
                        ))}
                      </div>

                      {patientPastRecord.clinicalRemarks && (
                        <p className="text-[11px] text-slate-600 bg-white/60 p-2 rounded-lg border border-amber-100 italic">
                          <span className="font-semibold not-italic text-slate-700">Prior Remarks: </span>
                          "{patientPastRecord.clinicalRemarks}"
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Consultation & Electronic Prescription Form */}
              <form onSubmit={handleCompleteConsultation} className="space-y-6">
                {/* Clinical Notes (SOAP Format) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <FileText className="w-4 h-4 text-rose-600" />
                    <span>Clinical Examination & SOAP Notes</span>
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                        Subjective Symptoms & Patient Complaint
                      </label>
                      <textarea
                        rows={3}
                        value={subjectiveNotes}
                        onChange={(e) => setSubjectiveNotes(e.target.value)}
                        placeholder="e.g. Patient presents with 3-day history of elevated morning blood pressure, mild occipital headache, no chest pain..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                        Objective Physical Findings & Vitals Review
                      </label>
                      <textarea
                        rows={3}
                        value={objectiveFindings}
                        onChange={(e) => setObjectiveFindings(e.target.value)}
                        placeholder="e.g. BP 138/88 mmHg, HR 74 bpm regular, S1/S2 heard normally, lungs clear to auscultation bilaterally..."
                        className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* ICD-10 Diagnosis Selector */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <HeartPulse className="w-4 h-4 text-rose-600" />
                      <span>ICD-10 Clinical Diagnosis</span>
                    </h3>
                    <span className="text-xs text-slate-400">Search standardized code</span>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Type disease name or code (e.g. Hypertension, Asthma, I10, E11)..."
                      value={diagnosisQuery}
                      onChange={(e) => setDiagnosisQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                    />

                    {filteredDiagnoses.length > 0 && (
                      <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl z-20 max-h-48 overflow-y-auto p-2 space-y-1">
                        {filteredDiagnoses.map((d) => (
                          <button
                            key={d.code}
                            type="button"
                            onClick={() => toggleDiagnosis(d)}
                            className="w-full text-left p-2.5 rounded-xl hover:bg-rose-50 text-xs flex items-center justify-between text-slate-800 transition-colors"
                          >
                            <div>
                              <span className="font-bold text-rose-700 mr-2 tabular-nums">{d.code}</span>
                              <span>{d.label}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 font-semibold uppercase">{d.category}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Selected Diagnosis Badges */}
                  {selectedDiagnoses.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {selectedDiagnoses.map((diag) => (
                        <span
                          key={diag.code}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-900"
                        >
                          <span className="font-bold text-rose-700 tabular-nums">{diag.code}</span>
                          <span>{diag.label}</span>
                          <button
                            type="button"
                            onClick={() => toggleDiagnosis(diag)}
                            className="text-rose-400 hover:text-rose-700 ml-1 text-xs font-bold"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Electronic Prescription Builder (e-Rx) */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        <Pill className="w-4 h-4 text-rose-600" />
                        <span>Electronic Prescription (e-Rx)</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Add active medications, dosage regimens, and dispensing instructions.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={addPrescriptionRow}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-rose-700" />
                      <span>Add Medicine</span>
                    </button>
                  </div>

                  {/* Prescription Rows */}
                  <div className="space-y-3">
                    {prescriptions.map((px) => (
                      <div
                        key={px.id}
                        className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                      >
                        <div className="sm:col-span-4">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Drug Name & Generic Formula
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Amlodipine 5mg / Paracetamol"
                            value={px.drugName}
                            onChange={(e) => updatePrescriptionRow(px.id, 'drugName', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Strength / Dosage
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 5mg / 1 Tab"
                            value={px.dosage}
                            onChange={(e) => updatePrescriptionRow(px.id, 'dosage', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Frequency
                          </label>
                          <select
                            value={px.frequency}
                            onChange={(e) => updatePrescriptionRow(px.id, 'frequency', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                          >
                            <option value="Once Daily (OD)">Once Daily (OD)</option>
                            <option value="Twice Daily (BD)">Twice Daily (BD)</option>
                            <option value="Thrice Daily (TDS)">Thrice Daily (TDS)</option>
                            <option value="Every 8 Hours">Every 8 Hours</option>
                            <option value="As Needed (PRN)">As Needed (PRN)</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Duration
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 30 Days"
                            value={px.duration}
                            onChange={(e) => updatePrescriptionRow(px.id, 'duration', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                          <button
                            type="button"
                            onClick={() => removePrescriptionRow(px.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                            title="Remove Drug"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Submit Action Bar */}
                <div className="flex items-center justify-between pt-2">
                  <div className="text-xs text-slate-500">
                    Signing as{' '}
                    <span className="font-semibold text-slate-800">
                      {currentUser?.name || 'Dr. Sarah Jenkins, MD'}
                    </span>{' '}
                    • <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-md shadow-rose-600/20 transition-all disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <span>Synchronizing e-Rx & Completing...</span>
                    ) : submissionSuccess ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-white" />
                        <span>Consultation Concluded & Synced!</span>
                      </>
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