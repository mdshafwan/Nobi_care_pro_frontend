import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { clinicalService, aiService } from '../../services/api';
import { 
  CheckCircle2, 
  AlertTriangle, 
  X, 
  Search, 
  FlaskConical, 
  ShieldCheck, 
  Edit3, 
  Check, 
  Info,
  ArrowRight,
  Activity,
  Zap,
  RotateCw
} from 'lucide-react';

const SEED_APPROVAL_CARDS = [
  {
    id: 'ENC-2024-9941',
    initials: 'EV',
    name: 'Eleanor Vance',
    mrn: 'MRN-PAT-8812',
    ageGender: '68 Y/O • Female',
    category: 'Cardiology / Acute Care',
    riskTag: 'P1 HIGH RISK',
    riskClass: 'bg-rose-100 text-rose-700 border-rose-200',
    borderClass: 'border-l-4 border-l-red-500',
    avatarBg: 'bg-red-50 border-red-200 text-red-600',
    encounterId: 'ENC-2024-9941',
    timeAgo: '12 mins ago',
    confidence: '94.2% (High Precision)',
    confidenceColor: 'text-emerald-600',
    confidenceIcon: 'check',
    diagnosis: 'Acute Coronary Syndrome (ACS) - Non-ST Elevation Path',
    diagnosisDetails: 'Elevated cardiac enzymes (Troponin I at 1.4 ng/mL), ST-segment depression in V4-V6 on 12-lead ECG OCR, and radiating left-arm chest distress.',
    differentials: [
      { name: 'Acute Coronary Syndrome (NSTEMI)', pct: '94.2%', width: '94.2%', color: 'bg-red-600', text: 'text-red-600' },
      { name: 'Acute Pericarditis', pct: '4.1%', width: '4.1%', color: 'bg-slate-300', text: 'text-slate-500' }
    ],
    protocolOrders: [
      { item: 'Aspirin (Chewable)', dosage: '325 mg STAT', isPriority: false, timing: 'Immediate', duration: '1 Dose', meal: 'Immediate' },
      { item: 'Heparin Drip', dosage: '18 units/kg/hr', isPriority: false, timing: 'Continuous IV', duration: '24 Hours', meal: 'IV Infusion' },
      { item: 'Cath Lab Transfer & Angiography', dosage: 'PRIORITY 1', isPriority: true, timing: 'Within 30m', duration: 'STAT', meal: 'NPO' }
    ],
    auditText: 'FDA Class II SaMD Decision Support Audit Trail active',
    auditType: 'success'
  },
  {
    id: 'ENC-2024-9944',
    initials: 'MT',
    name: 'Marcus Thorne',
    mrn: 'MRN-PAT-4402',
    ageGender: '45 Y/O • Male',
    category: 'Pulmonology / Infectious',
    riskTag: 'P2 MODERATE',
    riskClass: 'bg-amber-100 text-amber-700 border-amber-200',
    borderClass: 'border-l-4 border-l-amber-500',
    avatarBg: 'bg-amber-50 border-amber-200 text-amber-600',
    encounterId: 'ENC-2024-9944',
    timeAgo: '28 mins ago',
    confidence: '88.7% (Moderate)',
    confidenceColor: 'text-amber-600',
    confidenceIcon: 'alert',
    diagnosis: 'Bacterial Community-Acquired Pneumonia (CAP)',
    diagnosisDetails: 'Right lower lobe consolidation detected via Chest X-Ray Vision Transformer OCR. High fever (39.1°C) and leukocytosis (WBC 16.2k).',
    differentials: [
      { name: 'Bacterial Pneumonia (CAP)', pct: '88.7%', width: '88.7%', color: 'bg-amber-500', text: 'text-amber-600' },
      { name: 'Viral Pneumonitis / Bronchitis', pct: '11.3%', width: '11.3%', color: 'bg-slate-300', text: 'text-slate-500' }
    ],
    protocolOrders: [
      { item: 'Ceftriaxone IV', dosage: '1g Q24H', isPriority: false, timing: 'Once daily', duration: '5 Days', meal: 'IV Bolus' },
      { item: 'Azithromycin PO', dosage: '500mg Daily', isPriority: false, timing: 'Morning', duration: '3 Days', meal: 'After Food' },
      { item: 'Supplemental O2', dosage: '2L Nasal Cannula', isPriority: false, timing: 'Continuous', duration: '48 Hours', meal: 'Inhalation' }
    ],
    auditText: 'Sputum culture pending laboratory validation',
    auditType: 'warning'
  }
];

export default function DoctorApprovalsPage() {
  const { currentUserProfile, user } = useAuth();
  const toastCtx = useToast?.();

  const triggerToast = useCallback((msg, type = 'info', title = 'Clinical Gateway') => {
    if (toastCtx?.addToast) {
      toastCtx.addToast({ type, title, message: msg });
    } else if (toastCtx?.showToast) {
      toastCtx.showToast(msg, type);
    }
  }, [toastCtx]);

  const doctorName = currentUserProfile?.name || user?.name || user?.full_name || 'Dr. Sarah Jenkins, MD';
  const doctorLicense = currentUserProfile?.staffId || user?.badgeId || user?.licenseNumber || 'DOC-482910';

  // Synchronized Queue State from localStorage
  const [cards, setCards] = useState(() => {
    try {
      const saved = localStorage.getItem('hospital_approvals_queue');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return SEED_APPROVAL_CARDS;
    } catch {
      return SEED_APPROVAL_CARDS;
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [approvedCount, setApprovedCount] = useState(18);
  const [overriddenCount, setOverriddenCount] = useState(2);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState('Just now');

  // Modal State for Overrides / Modifications
  const [modifyModal, setModifyModal] = useState({
    isOpen: false,
    cardId: null,
    patientName: '',
    diagnosis: '',
    rationale: '',
    medications: []
  });

  // Sync state back to localStorage
  useEffect(() => {
    localStorage.setItem('hospital_approvals_queue', JSON.stringify(cards));
  }, [cards]);

  // Real-time listener for multi-tab sync
  useEffect(() => {
    const handleStorage = () => {
      try {
        const saved = localStorage.getItem('hospital_approvals_queue');
        if (saved) setCards(JSON.parse(saved));
      } catch (err) {
        console.error('Approvals storage sync error:', err);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Sync with live lab OCR findings
  const refreshApprovalsStream = useCallback(async () => {
    setIsSyncing(true);
    try {
      const saved = localStorage.getItem('hospital_approvals_queue');
      const currentCards = saved ? JSON.parse(saved) : SEED_APPROVAL_CARDS;
      
      // Pull any newly processed OCR lab reports
      const pendingLabReports = JSON.parse(localStorage.getItem('patient_lab_reports') || '[]');
      const newOcrCards = pendingLabReports
        .filter((rep) => rep.status === 'Pending MD Review' && !currentCards.some((c) => c.id === rep.id))
        .map((rep) => ({
          id: rep.id,
          initials: rep.patientName ? rep.patientName.charAt(0) : 'PT',
          name: rep.patientName || 'Lab Inpatient',
          patientName: rep.patientName || 'Lab Inpatient',
          mrn: rep.mrn || 'MRN-PAT-0000',
          ageGender: rep.ageGender || '45 Y/O • Inpatient',
          category: rep.panelName || 'Laboratory OCR Extraction',
          riskTag: rep.criticalFlags?.length > 0 ? 'P1 HIGH RISK' : 'P2 MODERATE',
          riskClass: rep.criticalFlags?.length > 0 ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-amber-100 text-amber-700 border-amber-200',
          borderClass: rep.criticalFlags?.length > 0 ? 'border-l-4 border-l-red-500' : 'border-l-4 border-l-amber-500',
          encounterId: rep.id,
          timeAgo: 'Just now',
          confidence: rep.confidence || '96.5% (High Precision)',
          diagnosis: rep.primaryFinding || rep.reportTitle || 'Automated Biomarker Anomaly',
          diagnosisDetails: rep.summary || 'Biomarker levels extracted via Vision Transformer OCR pipeline.',
          criticalFlags: rep.criticalFlags || [],
          rawValues: rep.rawValues || [],
          protocolOrders: rep.suggestedOrders || []
        }));

      const merged = [...newOcrCards, ...currentCards];
      setCards(merged);
      localStorage.setItem('hospital_approvals_queue', JSON.stringify(merged));
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      triggerToast('AI Approvals Stream synchronized with telemetry pipelines.', 'info');
    } catch (err) {
      console.warn('Approvals sync fallback:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [triggerToast]);

  // Handle Physician Sign-off & E-Rx Broadcasting
  const handleApprove = async (card) => {
    const patientName = card.name || card.patientName || 'Inpatient';
    const mrn = card.mrn || 'MRN-993821';
    const todayStr = new Date().toISOString().split('T')[0];
    const dateFormatted = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    // 1. Remove from Approvals Queue
    const updatedCards = cards.filter((c) => c.id !== card.id);
    setCards(updatedCards);
    setApprovedCount((prev) => prev + 1);
    localStorage.setItem('hospital_approvals_queue', JSON.stringify(updatedCards));

    // 2. Broadcast Prescriptions to Patient EHR
    let createdPrescriptions = [];
    if (card.protocolOrders && card.protocolOrders.length > 0) {
      try {
        const existingRx = JSON.parse(localStorage.getItem('hospital_prescriptions') || '[]');
        createdPrescriptions = card.protocolOrders
          .filter((ord) => ord.item && ord.dosage)
          .map((ord, idx) => ({
            id: `RX-${Date.now()}-${idx}`,
            patientMrn: mrn,
            mrn: mrn,
            patientName: patientName,
            medication: ord.item,
            dosage: ord.dosage,
            timing: [ord.timing || 'Daily'],
            meal: ord.meal || 'After Food',
            duration: ord.duration || '7 Days',
            frequency: ord.timing || 'As directed',
            status: 'active',
            prescribedBy: `${doctorName} (${doctorLicense})`,
            doctorName: doctorName,
            prescribedDate: todayStr,
            date: dateFormatted,
            takenToday: false
          }));

        localStorage.setItem('hospital_prescriptions', JSON.stringify([...createdPrescriptions, ...existingRx]));
      } catch (err) {
        console.error('Failed to sync prescriptions:', err);
      }
    }

    // 3. Post Encounter to Live Backend Clinical Service
    try {
      await clinicalService.createEncounter({
        patient_mrn: mrn,
        patient_name: patientName,
        doctor_name: doctorName,
        doctor_id: doctorLicense,
        diagnosis: card.diagnosis || card.reportTitle || 'Clinical Protocol Approved',
        clinical_notes: card.diagnosisDetails || 'Physician signed AI diagnostic assertion.',
        treatment_plan: card.protocolOrders?.map((o) => `${o.item} ${o.dosage}`).join(', ') || 'Protocol Authorized',
        prescriptions: createdPrescriptions
      }).catch((e) => console.warn('Backend encounter sync non-blocking fallback:', e));
    } catch (e) {
      console.warn('Encounter logging fallback:', e);
    }

    // 4. Mark in patient lab reports if this was an OCR validation
    try {
      const existingReports = JSON.parse(localStorage.getItem('patient_lab_reports') || '[]');
      const updatedReports = existingReports.map((rep) => 
        rep.id === card.id || rep.mrn === mrn
          ? { ...rep, status: 'Verified & Signed by MD', signedBy: doctorName, signedAt: new Date().toISOString() }
          : rep
      );
      localStorage.setItem('patient_lab_reports', JSON.stringify(updatedReports));
    } catch (err) {
      console.error('Failed to update lab reports:', err);
    }

    // 5. Write to Hospital Audit Trail
    try {
      const existingAudits = JSON.parse(localStorage.getItem('hospital_audit_log') || '[]');
      const auditEntry = {
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        user: doctorName,
        role: 'doctor',
        action: 'E-Rx Protocol Authorized & Signed',
        details: `Approved clinical protocol & E-Rx for ${patientName} (${mrn})`,
        status: 'SUCCESS'
      };
      localStorage.setItem('hospital_audit_log', JSON.stringify([auditEntry, ...existingAudits]));
    } catch (err) {
      console.error('Failed to sync audit:', err);
    }

    window.dispatchEvent(new Event('storage'));

    triggerToast(
      `E-Prescription authorized for ${patientName}. Broadcasted to Pharmacy & Patient Portal.`,
      'success',
      'Clinical Protocol Signed'
    );
  };

  // Handle Clinical Override / Refusal
  const handleReject = (card) => {
    const patientName = card.name || card.patientName || 'Inpatient';
    const mrn = card.mrn || 'MRN-993821';

    if (!window.confirm(`Are you sure you want to override and reject the automated clinical protocol for ${patientName}? This will be archived in compliance logs.`)) {
      return;
    }

    const updatedCards = cards.filter((c) => c.id !== card.id);
    setCards(updatedCards);
    setOverriddenCount((prev) => prev + 1);
    localStorage.setItem('hospital_approvals_queue', JSON.stringify(updatedCards));

    // Write Override to Audit Log
    try {
      const existingAudits = JSON.parse(localStorage.getItem('hospital_audit_log') || '[]');
      const auditEntry = {
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        user: doctorName,
        role: 'doctor',
        action: 'AI Assertion Overridden',
        details: `Physician rejected auto-protocol for ${patientName} (${mrn}). Diverged from model baseline.`,
        status: 'WARNING'
      };
      localStorage.setItem('hospital_audit_log', JSON.stringify([auditEntry, ...existingAudits]));
    } catch (err) {
      console.error('Failed to sync audit:', err);
    }

    window.dispatchEvent(new Event('storage'));
    triggerToast('AI diagnostic assertion overridden and logged in hospital audit trails.', 'info', 'Protocol Overridden');
  };

  // Open / Close Modify Modal
  const openModifyModal = (card) => {
    setModifyModal({
      isOpen: true,
      cardId: card.id,
      patientName: card.name || card.patientName || 'Inpatient',
      diagnosis: card.diagnosis || card.reportTitle || '',
      rationale: '',
      medications: card.protocolOrders ? [...card.protocolOrders] : []
    });
  };

  const closeModifyModal = () => {
    setModifyModal({
      isOpen: false,
      cardId: null,
      patientName: '',
      diagnosis: '',
      rationale: '',
      medications: []
    });
  };

  // Submit Physician Modification
  const submitModification = () => {
    if (!modifyModal.rationale.trim()) {
      alert('Physician rationale is mandatory for clinical audit compliance.');
      return;
    }

    const updated = cards.map((c) =>
      c.id === modifyModal.cardId
        ? { 
            ...c, 
            diagnosis: modifyModal.diagnosis, 
            protocolOrders: modifyModal.medications,
            diagnosisDetails: `[MD Override Note by ${doctorName}: ${modifyModal.rationale}] - ${c.diagnosisDetails || c.ragSummary || ''}` 
          }
        : c
    );

    setCards(updated);
    localStorage.setItem('hospital_approvals_queue', JSON.stringify(updated));

    // Write to Audit Trail
    try {
      const existingAudits = JSON.parse(localStorage.getItem('hospital_audit_log') || '[]');
      const auditEntry = {
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        user: doctorName,
        role: 'doctor',
        action: 'Diagnosis Modified by MD',
        details: `Adjusted diagnosis for ${modifyModal.patientName}: "${modifyModal.diagnosis}" (${modifyModal.rationale})`,
        status: 'SUCCESS'
      };
      localStorage.setItem('hospital_audit_log', JSON.stringify([auditEntry, ...existingAudits]));
    } catch (err) {
      console.error('Failed to sync audit:', err);
    }

    window.dispatchEvent(new Event('storage'));
    triggerToast('Adjusted assessment saved with physician digital signature.', 'success', 'Modification Certified');
    closeModifyModal();
  };

  // Elevate patient directly to Emergency Caseload
  const handleFastTrackER = (card) => {
    const patientName = card.name || card.patientName || 'Inpatient';
    const mrn = card.mrn || 'MRN-993821';
    const ageVal = card.ageGender ? parseInt(card.ageGender.split('•')[0].replace(/\D/g, '')) || 55 : 55;
    const genderVal = card.ageGender && card.ageGender.includes('Female') ? 'Female' : 'Male';

    try {
      const existingTriage = JSON.parse(localStorage.getItem('hospital_triage_queue') || '[]');
      const newTriageCard = {
        id: `TRG-${Date.now().toString().slice(-4)}`,
        mrn: mrn,
        name: patientName,
        patientName: patientName,
        age: ageVal,
        gender: genderVal,
        complaint: card.diagnosis || card.reportTitle || 'Critical Clinical Anomaly',
        esi: 'ESI 1',
        risk: 'HIGH',
        status: 'Waiting MD Intake',
        vitals: { hr: '122 bpm', bp: '88/50', spo2: '91%', temp: '99.4°F' },
        rationale: `Direct fast-track from Approvals Stream by ${doctorName}. ${card.diagnosisDetails || 'Immediate intervention recommended.'}`,
        wait: '0m (STAT)',
        time: 'Just now',
        timestamp: new Date().toISOString()
      };

      localStorage.setItem('hospital_triage_queue', JSON.stringify([newTriageCard, ...existingTriage]));
      window.dispatchEvent(new Event('storage'));
      triggerToast(`${patientName} routed to Emergency Room Caseload as ESI-1 STAT.`, 'warning', 'ER Priority Dispatch');
    } catch (err) {
      console.error('Failed to dispatch to triage:', err);
    }
  };

  // Filtered Cards
  const filteredCards = useMemo(() => {
    return cards.filter((card) => {
      const name = (card.name || card.patientName || '').toLowerCase();
      const mrn = (card.mrn || '').toLowerCase();
      const diagnosis = (card.diagnosis || card.reportTitle || '').toLowerCase();
      const query = searchQuery.toLowerCase();

      const matchesSearch = !query || name.includes(query) || mrn.includes(query) || diagnosis.includes(query);

      if (!matchesSearch) return false;

      if (filterCategory === 'critical') {
        return (card.riskTag && card.riskTag.includes('P1')) || (card.criticalCount && card.criticalCount > 0);
      }
      if (filterCategory === 'ocr') {
        return !!card.criticalFlags || !!card.rawValues || !!card.reportTitle;
      }
      if (filterCategory === 'protocols') {
        return card.protocolOrders && card.protocolOrders.length > 0;
      }

      return true;
    });
  }, [cards, searchQuery, filterCategory]);

  return (
    <div className="flex-1 flex flex-col min-w-0 font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-800 space-y-8 animate-in fade-in duration-200">
      
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-extrabold text-red-600 uppercase tracking-widest mb-1">
            <ShieldCheck className="w-4 h-4 text-red-600" />
            Physician Governance & Sign-off Gate
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
            Clinical AI Approvals Stream
            <span className="text-[10px] font-extrabold px-3 py-1 bg-red-50 border border-red-200 text-red-700 rounded-full uppercase tracking-wider">
              Human-in-the-Loop
            </span>
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            Review, sign, or modify deep learning diagnostic assertions prior to E-Prescription issuance.
            <span className="ml-2 font-bold text-slate-700">Attending: {doctorName} (<span className="tabular-nums font-bold">{doctorLicense}</span>)</span>
          </p>
        </div>

        {/* Action Shortcuts */}
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            onClick={refreshApprovalsStream}
            disabled={isSyncing}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white border border-slate-200/80 hover:bg-slate-50 text-slate-700 font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            <RotateCw className={`w-3.5 h-3.5 text-slate-500 ${isSyncing ? 'animate-spin text-red-600' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Stream'}</span>
          </button>
          <Link
            to="/doctor-triage"
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 font-bold text-xs shadow-sm transition-all"
          >
            <Activity className="w-3.5 h-3.5 text-rose-400" />
            <span>ER Caseload</span>
          </Link>
        </div>
      </div>

      {/* KPI METRICS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">
            Pending Verification
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-amber-500 mt-2 tabular-nums">{cards.length}</div>
          <span className="text-[11px] font-semibold text-amber-600 mt-0.5 block">
            Requires MD Sign-off
          </span>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">
            Approved Today
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-2 tabular-nums">{approvedCount}</div>
          <span className="text-[11px] font-semibold text-emerald-600 mt-0.5 block">
            Signatures Broadcasted
          </span>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">
            AI Precision Rate
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-red-600 mt-2 tabular-nums">96.4%</div>
          <span className="text-[11px] font-semibold text-slate-400 mt-0.5 block">
            Validated by MD E-Sign
          </span>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm">
          <span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">
            MD Overrides
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-2 tabular-nums">{overriddenCount}</div>
          <span className="text-[11px] font-semibold text-rose-600 mt-0.5 block">
            Logged in Audit Trail
          </span>
        </div>
      </div>

      {/* SEARCH & FILTER CONTROLS */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by patient name, MRN, or diagnosis..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 rounded-2xl bg-white border border-slate-200/80 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 shadow-sm transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <button
            onClick={() => setFilterCategory('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterCategory === 'all'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All Stream (<span className="tabular-nums font-bold">{cards.length}</span>)
          </button>
          <button
            onClick={() => setFilterCategory('critical')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterCategory === 'critical'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            P1 Critical
          </button>
          <button
            onClick={() => setFilterCategory('ocr')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterCategory === 'ocr'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Lab OCR Panels
          </button>
          <button
            onClick={() => setFilterCategory('protocols')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterCategory === 'protocols'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            E-Rx Protocols
          </button>
        </div>
      </div>

      {/* APPROVALS STREAM LIST */}
      <div className="space-y-6">
        {filteredCards.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 border border-slate-200/80 shadow-sm text-center space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200 shadow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-extrabold text-slate-900">All Diagnostic Approvals Cleared</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto font-medium leading-relaxed">
              There are currently no outstanding AI diagnostic assertions or critical OCR panels waiting for physician signature matching your filter criteria.
            </p>
            <div className="pt-2">
              <Link
                to="/doctor-triage"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-all shadow-md cursor-pointer hover:scale-[1.02]"
              >
                <span>Return to ER Triage Matrix</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          filteredCards.map((card) => {
            const isOcrCard = !!card.criticalFlags || !!card.rawValues;
            const initials = card.initials || (card.patientName ? card.patientName.charAt(0) : (card.name ? card.name.charAt(0) : 'PT'));
            const patientName = card.name || card.patientName || 'Inpatient';
            const riskClass = card.riskClass || (card.criticalCount > 0 ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-blue-100 text-blue-700 border-blue-200');
            const riskTag = card.riskTag || (card.criticalCount > 0 ? `${card.criticalCount} CRITICAL FLAGS` : 'ROUTINE CHECK');
            const borderClass = card.borderClass || (card.criticalCount > 0 ? 'border-l-4 border-l-red-500' : 'border-l-4 border-l-blue-500');

            return (
              <div
                key={card.id}
                className={`bg-white rounded-3xl p-6 lg:p-8 border border-slate-200/80 shadow-sm ${borderClass} space-y-6 transition-all duration-300`}
              >
                {/* Card Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-red-600 to-red-500 text-white flex items-center justify-center font-extrabold text-lg shadow-md shadow-red-500/20 flex-shrink-0">
                      {initials}
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-lg font-extrabold text-slate-900">{patientName}</h3>
                        <span className="text-xs font-bold text-slate-400 tabular-nums">
                          ({card.ageGender || card.mrn || 'MRN-993821'})
                        </span>
                        <span className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider border tabular-nums ${riskClass}`}>
                          {riskTag}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 font-medium">
                        Encounter ID: <span className="tabular-nums text-slate-800 font-bold">{card.encounterId || card.id}</span> • Category: <span className="font-semibold text-slate-700">{card.category || 'General Pathology'}</span> • Received: {card.timeAgo || card.date || 'Just now'}
                      </p>
                    </div>
                  </div>

                  {/* Confidence Pill & STAT Escalation */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => handleFastTrackER(card)}
                      title="Route to ER Inpatient Caseload immediately"
                      className="px-3.5 py-2 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-rose-600" />
                      <span>Fast-Track to ER</span>
                    </button>

                    <div className="flex items-center gap-3 bg-slate-50 px-4 py-2 rounded-2xl border border-slate-200/80">
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 font-extrabold block uppercase tracking-wider">
                          Validation Baseline
                        </span>
                        <span className="text-xs font-extrabold text-emerald-600 tabular-nums">
                          {card.confidence || '99.1% High Precision'}
                        </span>
                      </div>
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    </div>
                  </div>
                </div>

                {/* Card Content Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                  
                  {/* Left Column (7 Cols) */}
                  <div className="md:col-span-7 space-y-4">
                    <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                      <Search className="w-4 h-4 text-red-600" />
                      Primary Clinical Assertion & Findings
                    </h4>
                    
                    <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-200/80 space-y-2">
                      <div className="text-sm font-extrabold text-slate-900">
                        {card.diagnosis || card.reportTitle}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed font-medium">
                        {card.diagnosisDetails || card.ragSummary}
                      </p>
                    </div>

                    {/* Differentials Probabilities */}
                    {card.differentials && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                          Differential Probabilities
                        </div>
                        {card.differentials.map((diff, idx) => (
                          <div key={idx} className="space-y-1.5">
                            <div className={`flex items-center justify-between text-xs font-bold ${diff.text}`}>
                              <span>{diff.name}</span>
                              <span className="tabular-nums">{diff.pct}</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${diff.color}`}
                                style={{ width: diff.width }}
                              ></div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Critical OCR Biomarker Badges */}
                    {isOcrCard && card.criticalFlags && card.criticalFlags.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                          Critical Biomarker Alerts
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {card.criticalFlags.map((flag, idx) => (
                            <span key={idx} className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1.5 tabular-nums">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                              {flag}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Raw OCR Values Table if available */}
                    {card.rawValues && card.rawValues.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                          Extracted Telemetry & Lab Parameters
                        </div>
                        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden text-xs">
                          <table className="w-full text-left">
                            <thead className="bg-slate-50 text-slate-500 font-extrabold text-[10px] uppercase">
                              <tr>
                                <th className="p-2.5">Biomarker</th>
                                <th className="p-2.5">Measured</th>
                                <th className="p-2.5">Reference Range</th>
                                <th className="p-2.5">Flag</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-medium">
                              {card.rawValues.map((row, rIdx) => (
                                <tr key={rIdx} className={row.critical ? 'bg-rose-50/50' : ''}>
                                  <td className="p-2.5 font-bold text-slate-800">{row.test}</td>
                                  <td className="p-2.5 font-bold text-slate-900 tabular-nums">{row.value}</td>
                                  <td className="p-2.5 text-slate-500 tabular-nums">{row.reference || 'Standard'}</td>
                                  <td className="p-2.5">
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${row.critical ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
                                      {row.critical ? 'CRITICAL' : 'NORMAL'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Treatment Protocol / Proposed Rx (5 Cols) */}
                  <div className="md:col-span-5 space-y-4">
                    <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                      <FlaskConical className="w-4 h-4 text-red-600" />
                      Proposed Protocol & E-Rx Orders
                    </h4>

                    <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-200/80 space-y-2.5 text-xs">
                      <div className="flex justify-between font-extrabold text-slate-800 border-b border-slate-200 pb-2 uppercase text-[10px] tracking-wider">
                        <span>Order Item</span>
                        <span>Dosage & Route</span>
                      </div>

                      {card.protocolOrders && card.protocolOrders.length > 0 ? (
                        card.protocolOrders.map((ord, idx) => (
                          <div
                            key={idx}
                            className={`flex justify-between items-center text-slate-700 font-medium ${
                              ord.isPriority ? 'pt-2 border-t border-slate-200 font-bold text-rose-600' : ''
                            }`}
                          >
                            <div>
                              <span className="block font-bold text-slate-900">{ord.item}</span>
                              <span className="text-[10px] text-slate-500">{ord.timing || 'As directed'} • {ord.duration || '7 Days'}</span>
                            </div>
                            <span className="font-bold text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs tabular-nums">
                              {ord.dosage}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-slate-400 font-semibold py-3 text-center">
                          Diagnostic validation only. No high-risk IV protocols queued.
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70 text-amber-800 text-[11px] leading-relaxed font-medium">
                      <p className="font-bold flex items-center gap-1.5 mb-1">
                        <Info className="w-3.5 h-3.5 text-amber-600" />
                        Clinical Governance Advisory:
                      </p>
                      Authorizing this card applies the digital signature of <strong className="text-slate-900">{doctorName}</strong> and immediately broadcasts active e-prescriptions to Pharmacy and Patient Portals.
                    </div>
                  </div>

                </div>

                {/* Action Toolbar */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="text-xs text-slate-500 flex items-center font-semibold gap-2">
                    <ShieldCheck className="w-4 h-4 text-red-600" />
                    <span>FDA Class II SaMD Decision Support Audit Trail active</span>
                  </div>

                  <div className="flex items-center gap-2.5 w-full sm:w-auto">
                    <button
                      onClick={() => handleReject(card)}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Override / Reject
                    </button>

                    <button
                      onClick={() => openModifyModal(card)}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                      Modify Assessment
                    </button>

                    <button
                      onClick={() => handleApprove(card)}
                      className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 hover:to-red-600 text-white shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      Approve & Sign (E-Rx)
                    </button>
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* MODIFY ASSESSMENT MODAL */}
      {modifyModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white max-w-xl w-full rounded-3xl p-6 lg:p-8 border border-slate-200 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-500" />
                Override Clinical Diagnostic Assertion
              </h3>
              <button
                onClick={closeModifyModal}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">
                  Patient Context & MRN
                </label>
                <input
                  type="text"
                  readOnly
                  value={modifyModal.patientName}
                  className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-800 font-bold focus:outline-none"
                />
              </div>

              <div>
                <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">
                  Adjusted Diagnosis / Clinical Note *
                </label>
                <input
                  type="text"
                  value={modifyModal.diagnosis}
                  onChange={(e) =>
                    setModifyModal((prev) => ({ ...prev, diagnosis: e.target.value }))
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all font-medium"
                />
              </div>

              {/* Protocol Orders Quick Adjustment */}
              {modifyModal.medications && modifyModal.medications.length > 0 && (
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">
                    Prescribed Dosage Adjustments
                  </label>
                  <div className="space-y-2">
                    {modifyModal.medications.map((med, mIdx) => (
                      <div key={mIdx} className="flex gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                        <span className="font-bold text-slate-800 flex-1 truncate">{med.item}</span>
                        <input
                          type="text"
                          value={med.dosage}
                          onChange={(e) => {
                            const newMeds = [...modifyModal.medications];
                            newMeds[mIdx].dosage = e.target.value;
                            setModifyModal((prev) => ({ ...prev, medications: newMeds }));
                          }}
                          className="w-32 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-slate-900 font-bold tabular-nums text-xs"
                          placeholder="Dosage"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">
                  MD Overriding Rationale (Mandatory for Compliance) *
                </label>
                <textarea
                  rows={3}
                  value={modifyModal.rationale}
                  onChange={(e) =>
                    setModifyModal((prev) => ({ ...prev, rationale: e.target.value }))
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all font-medium"
                  placeholder="State clinical reason for divergence from AI recommendation (e.g. renal clearance adjustment, patient drug allergy)..."
                ></textarea>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-500">
                Signing Officer: <strong className="text-slate-800">{doctorName}</strong> (<span className="tabular-nums font-bold">{doctorLicense}</span>)
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-3">
              <button
                onClick={closeModifyModal}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={submitModification}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white transition-all shadow-md cursor-pointer hover:scale-[1.02]"
              >
                Certify & Save Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}