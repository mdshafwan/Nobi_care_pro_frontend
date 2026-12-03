import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useClinical } from '../../context/ClinicalContext';
import { useToast } from '../../context/ToastContext';
import { queueService, clinicalService, opsService } from '../../services/api';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import {
  Activity,
  Heart,
  Droplet,
  ArrowUpRight,
  CheckCircle2,
  Stethoscope,
  FileText,
  Calendar,
  Sparkles,
  Bed,
  Pill,
  Plus,
  Clock,
  X,
  Check,
  MessageSquare,
  Radio,
  ShieldCheck,
  AlertTriangle,
  Ticket,
  RefreshCw
} from 'lucide-react';



ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);



// Tokens that still need attention. COMPLETED and CANCELLED are never shown.
const ACTIVE_TOKEN_STATUSES = ['WAITING', 'IN_CONSULTATION', 'DISPATCHED_TO_ER', 'EMERGENCY'];


const normalizeStatus = (value) =>
  String(value || '').trim().toUpperCase().replace(/\s+/g, '_');


const formatRupees = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;



// Converts a prescription from the backend into the shape this card uses.
// Accepts both the backend names (medication_name, frequency, prescribed_by, taken_today)
// and the card names, so a new row or a toggle response maps the same way.
const toMedicineRow = (rx) => ({
  id: rx.id,
  name: rx.name ?? rx.medication_name ?? 'Medicine',
  schedule: rx.schedule ?? rx.frequency ?? '',
  meal: rx.meal ?? '',
  prescribedBy: rx.prescribedBy ?? rx.prescribed_by ?? '',
  taken: Boolean(rx.taken ?? rx.taken_today)
});



export default function PatientOverviewPage() {
  const { user, currentUser } = useAuth();
  const clinicalContext = useClinical();
  const { showToast } = useToast();
  const navigate = useNavigate();



  const [isSyncing, setIsSyncing] = useState(false);



  // Patient profile from the auth state. No demo fallback for MRN or name.
  const activeUser = currentUser || user;
  const mrn = activeUser?.staffOrMrnId || activeUser?.mrn || '';
  const fullName = activeUser?.fullName || activeUser?.name || 'Patient';
  const firstName = fullName.split(' ')[0] || fullName;



  // Real Database States
  const [admissionInfo, setAdmissionInfo] = useState(null);
  const [triageStatus, setTriageStatus] = useState(null);
  const [opdToken, setOpdToken] = useState(null);
  const [latestEncounter, setLatestEncounter] = useState(null);
  const [medications, setMedications] = useState([]);
  const [vitalsHistory, setVitalsHistory] = useState([]);


  const [vitals, setVitals] = useState({
    systolic: 120,
    diastolic: 80,
    heartRate: 72,
    spo2: 98,
    bloodSugar: 98,
    lastUpdated: 'Live Monitor'
  });



  // Modal States
  const [isLogVitalsModalOpen, setIsLogVitalsModalOpen] = useState(false);
  const [inputSystolic, setInputSystolic] = useState('120');
  const [inputDiastolic, setInputDiastolic] = useState('80');
  const [inputHeartRate, setInputHeartRate] = useState('72');
  const [inputSpo2, setInputSpo2] = useState('98');
  const [inputBloodSugar, setInputBloodSugar] = useState('98');



  const [isAddMedModalOpen, setIsAddMedModalOpen] = useState(false);
  const [newMedName, setNewMedName] = useState('');
  const [newMedDosage, setNewMedDosage] = useState('1 Tablet');
  const [newMedTiming, setNewMedTiming] = useState('Daily');
  const [newMedMeal, setNewMedMeal] = useState('After Food');



  // Active token only. The server returns only this patient's rows for patient
  // accounts, and this filter keeps completed or cancelled rows out of the banner.
  const syncActiveToken = useCallback(async () => {
    if (!mrn) {
      setOpdToken(null);
      return;
    }


    try {
      const rows = await queueService.getActiveQueue();
      const list = Array.isArray(rows) ? rows : [];


      const mine = list.filter(
        (item) =>
          String(item.mrn || '') === String(mrn) &&
          ACTIVE_TOKEN_STATUSES.includes(normalizeStatus(item.status))
      );


      const latestItem = mine[mine.length - 1];


      if (latestItem && (latestItem.tokenNumber || latestItem.token)) {
        setOpdToken({
          token: latestItem.tokenNumber || latestItem.token,
          department: latestItem.department || 'Internal Medicine',
          room: latestItem.room || latestItem.chamber || 'Room 302',
          doctor: latestItem.doctorName || latestItem.doctor || 'Dr. Sarah Jenkins, MD',
          priority: latestItem.priority || 'Routine',
          time: latestItem.tokenIssuedAt || latestItem.time || 'Live Queue',
          status: latestItem.status || 'WAITING',
          fee: latestItem.fee || latestItem.consultationFee || 0
        });
      } else {
        setOpdToken(null);
      }
    } catch (err) {
      // Keep the last known state if the request fails.
      console.warn('Active token sync failed:', err);
    }
  }, [mrn]);



  // Load the rest of the patient record from PostgreSQL via FastAPI
  const syncWithBackend = useCallback(async () => {
    if (!mrn) return;
    setIsSyncing(true);



    try {
      const [encountersRes, vitalsRes, rxsRes, admissionRes] = await Promise.allSettled([
        clinicalService.getPatientEncounters(mrn),
        clinicalService.getPatientVitals(mrn),
        clinicalService.getPatientPrescriptions(mrn),
        opsService.getPatientAdmission(mrn)
      ]);



      // 1. Clinical Encounters
      if (encountersRes.status === 'fulfilled' && encountersRes.value) {
        const encounters = Array.isArray(encountersRes.value) ? encountersRes.value : [];
        if (encounters.length > 0) {
          setLatestEncounter(encounters[0]);
        }
      }



      // 2. Live 7-Day Vitals Progression from PostgreSQL
      if (vitalsRes.status === 'fulfilled' && Array.isArray(vitalsRes.value) && vitalsRes.value.length > 0) {
        const records = vitalsRes.value;
        const latest = records[records.length - 1];
        setVitals({
          systolic: latest.systolic,
          diastolic: latest.diastolic,
          heartRate: latest.heartRate,
          spo2: latest.spo2,
          bloodSugar: latest.bloodSugar,
          lastUpdated: latest.lastUpdated || 'Live Telemetry'
        });
        setVitalsHistory(records);
        setInputSystolic(String(latest.systolic));
        setInputDiastolic(String(latest.diastolic));
        setInputHeartRate(String(latest.heartRate));
        setInputSpo2(String(latest.spo2));
        setInputBloodSugar(String(latest.bloodSugar));
      }



      // 3. Prescriptions from PostgreSQL, mapped to the card's field names
      if (rxsRes.status === 'fulfilled' && Array.isArray(rxsRes.value)) {
        setMedications(rxsRes.value.map(toMedicineRow));
      }



      // 4. Inpatient Admission / Bed Release Status from PostgreSQL
      if (admissionRes.status === 'fulfilled' && admissionRes.value) {
        setAdmissionInfo(admissionRes.value);
      } else {
        setAdmissionInfo({
          isAdmitted: false,
          careType: 'Outpatient',
          ward: 'Ambulatory Care',
          bed: 'None (Bed Released)',
          status: 'Discharged & Recovered',
          attendingPhysician: opdToken?.doctor || 'Dr. Sarah Jenkins, MD',
          diagnosis: 'Routine Clinical Follow-Up',
          recoveryStatus: 'All Master Beds Released'
        });
      }
    } catch (err) {
      console.warn('Backend sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [mrn, opdToken?.doctor]);



  // Full record once on open
  useEffect(() => {
    syncWithBackend();
  }, [syncWithBackend]);



  // Active token every 5 seconds, so a new token appears without a manual refresh
  useEffect(() => {
    syncActiveToken();
    const intervalId = setInterval(syncActiveToken, 5000);
    return () => clearInterval(intervalId);
  }, [syncActiveToken]);



  // Handle Mark Medication Taken (Direct PostgreSQL update)
  // The backend returns taken_today, so that is the field read here.
  const handleToggleMed = async (med) => {
    try {
      const updated = await clinicalService.togglePrescriptionTaken(med.id);
      const nowTaken = Boolean(updated.taken_today ?? updated.taken);
      setMedications((prev) =>
        prev.map((m) => (m.id === med.id ? { ...m, taken: nowTaken } : m))
      );
      if (clinicalContext?.toggleMedication) {
        clinicalContext.toggleMedication(med.id);
      }
      showToast(`${med.name} marked as ${nowTaken ? 'Taken ✓' : 'Pending'}`);
    } catch (e) {
      showToast('Could not update medication status', 'error');
    }
  };



  // Handle Add Custom Medication (Direct PostgreSQL write)
  const handleAddCustomMedication = async (e) => {
    e.preventDefault();
    if (!newMedName.trim()) return;



    try {
      const created = await clinicalService.addPatientPrescription({
        mrn,
        name: newMedName.trim(),
        dosage: newMedDosage,
        frequency: newMedTiming,
        meal: newMedMeal,
        prescribed_by: 'Self-Added Reminder'
      });
      const row = toMedicineRow(created);
      setMedications((prev) => [row, ...prev]);
      setNewMedName('');
      setIsAddMedModalOpen(false);
      showToast(`Added ${row.name} to your schedule!`, 'success');
    } catch (err) {
      showToast('Failed to save medication reminder', 'error');
    }
  };



  // Handle Log Vitals (Direct PostgreSQL write)
  const handleSaveVitals = async (e) => {
    e.preventDefault();
    try {
      const newRecord = await clinicalService.logPatientVitals({
        mrn,
        systolic: Number(inputSystolic) || 120,
        diastolic: Number(inputDiastolic) || 80,
        heartRate: Number(inputHeartRate) || 72,
        spo2: Number(inputSpo2) || 98,
        bloodSugar: Number(inputBloodSugar) || 98
      });



      setVitals({
        systolic: newRecord.systolic,
        diastolic: newRecord.diastolic,
        heartRate: newRecord.heartRate,
        spo2: newRecord.spo2,
        bloodSugar: newRecord.bloodSugar,
        lastUpdated: newRecord.lastUpdated
      });



      setVitalsHistory((prev) => [...prev, newRecord]);
      setIsLogVitalsModalOpen(false);
      showToast('Biometrics updated: Your vitals have been logged to PostgreSQL!', 'success');
    } catch (err) {
      showToast('Failed to save vitals to database', 'error');
    }
  };



  // Dynamic 7-Day Chart Trend from Real PostgreSQL History
  const chartData = useMemo(() => {
    if (vitalsHistory.length > 0) {
      const recent = vitalsHistory.slice(-7);
      return {
        labels: recent.map((r) => r.day || 'Log'),
        datasets: [
          {
            label: 'Systolic BP (mmHg)',
            data: recent.map((r) => r.systolic),
            borderColor: '#dc2626',
            backgroundColor: 'rgba(220, 38, 38, 0.08)',
            fill: true,
            tension: 0.35,
            pointBackgroundColor: '#dc2626',
            pointRadius: 4
          },
          {
            label: 'Heart Rate (BPM)',
            data: recent.map((r) => r.heartRate),
            borderColor: '#2563eb',
            tension: 0.35,
            pointBackgroundColor: '#2563eb',
            pointRadius: 4
          },
          {
            label: 'Diastolic BP (mmHg)',
            data: recent.map((r) => r.diastolic),
            borderColor: '#94a3b8',
            borderDash: [4, 4],
            tension: 0.35,
            pointBackgroundColor: '#94a3b8',
            pointRadius: 3
          }
        ]
      };
    }



    return {
      labels: ['Today'],
      datasets: [
        {
          label: 'Systolic BP (mmHg)',
          data: [vitals.systolic],
          borderColor: '#dc2626',
          fill: true
        },
        {
          label: 'Heart Rate (BPM)',
          data: [vitals.heartRate],
          borderColor: '#2563eb'
        },
        {
          label: 'Diastolic BP (mmHg)',
          data: [vitals.diastolic],
          borderColor: '#94a3b8'
        }
      ]
    };
  }, [vitalsHistory, vitals]);



  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        labels: { font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' } }
      },
      tooltip: {
        backgroundColor: '#0f172a',
        padding: 10,
        titleFont: { family: 'Plus Jakarta Sans', size: 12, weight: 'bold' },
        bodyFont: { family: 'Plus Jakarta Sans', size: 11 }
      }
    },
    scales: {
      y: {
        grid: { color: '#f1f5f9' },
        ticks: { font: { family: 'Plus Jakarta Sans', size: 10, weight: '600' }, color: '#64748b' }
      },
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Plus Jakarta Sans', size: 10, weight: '600' }, color: '#64748b' }
      }
    }
  };



  const completedCount = medications.filter((m) => m.taken).length;
  const adherencePercent = medications.length > 0 ? Math.round((completedCount / medications.length) * 100) : 100;



  // Attending Physician & Review Calculations
  const dynamicDoctorName =
    latestEncounter?.lastDoctorName ||
    opdToken?.doctor ||
    admissionInfo?.attendingPhysician ||
    'Dr. Sarah Jenkins, MD';



  const dynamicDoctorSpecialty =
    latestEncounter?.specialty ||
    opdToken?.department ||
    'Internal Medicine & Acute Care';



  const dynamicReviewTitle = opdToken?.department
    ? `${opdToken.department} Consultation (${opdToken.room || 'Room 302'})`
    : latestEncounter?.primaryDiagnosis
    ? `Follow-up: ${latestEncounter.primaryDiagnosis}`
    : 'General Health Follow-up';



  const dynamicReviewSchedule = opdToken?.token
    ? `Token #${opdToken.token} • ${opdToken.status || 'Active in Queue'}`
    : 'Walk-in & Digital Token Available';



  return (
    <div className="space-y-6 antialiased font-['Plus_Jakarta_Sans',sans-serif] text-slate-900">


      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-[#0b1329] via-[#0f172a] to-[#3b0d11] rounded-3xl p-7 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-xl border border-slate-800 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />


        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-red-400 bg-red-950/80 px-2.5 py-0.5 rounded-full border border-red-800/60">
              Personal Health Intelligence
            </span>
            <span className="text-xs font-bold text-slate-300 bg-white/10 px-2.5 py-0.5 rounded-full tabular-nums">
              MRN: {mrn || '—'}
            </span>
            {isSyncing && (
              <span className="text-[10px] font-bold text-teal-300 bg-teal-950/80 px-2.5 py-0.5 rounded-full border border-teal-800/60 flex items-center gap-1">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                Live PostgreSQL Synced
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Welcome back, {firstName}
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm mt-1.5 max-w-xl font-medium leading-relaxed">
            Your clinical telemetry stream is connected. Admissions, front-desk OPD tokens, and physician e-prescriptions are synchronized live from your hospital database.
          </p>
        </div>


        <div className="relative z-10 flex flex-wrap gap-2.5">
          <Link
            to="/symptom-checker"
            className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-md shadow-red-600/30 transition flex items-center gap-2 cursor-pointer"
          >
            <Activity className="w-4 h-4" />
            Check Symptoms
          </Link>
          <Link
            to="/lab-ocr"
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl backdrop-blur-sm border border-white/15 transition flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-red-300" />
            View Lab OCR
          </Link>
          <Link
            to="/care-messages"
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl backdrop-blur-sm border border-white/15 transition flex items-center gap-2 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-emerald-400" />
            Care Team Desk
          </Link>
        </div>
      </div>



      {/* Live OPD Queue Intake Banner (active tokens only) */}
      {opdToken && (
        <div className="rounded-3xl p-6 border shadow-sm transition bg-gradient-to-r from-blue-500/10 via-blue-500/5 to-white border-blue-300 ring-2 ring-blue-500/10 animate-in fade-in duration-300">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                <Ticket className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-300 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-ping"></span>
                    OPD Consultation Token Active
                  </span>
                  <span className="text-xs font-extrabold text-blue-900 tabular-nums">
                    Token #{opdToken.token} • {opdToken.department}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Assigned Room: {opdToken.room} • {opdToken.doctor}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 font-medium tabular-nums">
                  Priority: <span className="font-bold text-slate-900">{opdToken.priority}</span> • Intake Time: <span className="font-bold text-slate-900">{opdToken.time}</span> • Status: <span className="font-bold text-blue-700">{opdToken.status}</span>
                </p>
              </div>
            </div>


            <div className="flex items-center gap-3 self-end sm:self-auto">
              <div className="text-right hidden sm:block">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Consultation Fee</span>
                <span className="text-sm font-black text-slate-900 tabular-nums">{formatRupees(opdToken.fee)} Paid</span>
              </div>
              <Link
                to="/care-messages"
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <Clock className="w-4 h-4 text-white" />
                <span>Notify Reception</span>
              </Link>
            </div>
          </div>
        </div>
      )}



      {/* Emergency Triage Pending Banner */}
      {triageStatus && !admissionInfo?.isAdmitted && (
        <div className="rounded-3xl p-6 border shadow-sm transition bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-white border-amber-300 ring-2 ring-amber-500/10 animate-in fade-in duration-300">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm animate-pulse">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-ping"></span>
                    Emergency Triage Active
                  </span>
                  <span className="text-xs font-bold text-amber-900 tabular-nums">
                    Priority: <strong>{triageStatus.esi || 'ESI-2'}</strong> ({triageStatus.risk || 'High Risk'})
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Case Dispatched to Emergency Physician Caseload
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 font-medium">
                  Chief Complaint: <span className="font-bold text-slate-800">{triageStatus.complaint}</span> • Attending ER Physician: <span className="font-bold text-slate-800">{dynamicDoctorName}</span>
                </p>
              </div>
            </div>


            <div className="flex items-center gap-3 self-end sm:self-auto">
              <div className="text-right hidden sm:block">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Queue Status</span>
                <span className="text-xs font-extrabold text-amber-700">Awaiting Bed Assignment</span>
              </div>
              <Link
                to="/care-messages"
                className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <Radio className="w-4 h-4 text-white animate-pulse" />
                <span>Contact Nurse Desk</span>
              </Link>
            </div>
          </div>
        </div>
      )}



      {/* Dynamic Admission Banner */}
      {admissionInfo && !triageStatus && (
        <div className={`rounded-3xl p-6 border shadow-sm transition flex flex-col md:flex-row md:items-center justify-between gap-5 ${
          admissionInfo.isAdmitted
            ? 'bg-gradient-to-r from-red-50/90 via-white to-slate-50 border-red-200 ring-2 ring-red-500/10'
            : 'bg-gradient-to-r from-emerald-50/70 via-white to-slate-50 border-emerald-200'
        }`}>
          <div className="flex items-start sm:items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm ${
              admissionInfo.isAdmitted ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
            }`}>
              {admissionInfo.isAdmitted ? <Bed className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
            </div>


            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  admissionInfo.isAdmitted
                    ? 'bg-red-100 text-red-800 border-red-200'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}>
                  {admissionInfo.isAdmitted ? 'Active Inpatient Admission' : 'Outpatient / Discharged Status'}
                </span>
                <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${admissionInfo.isAdmitted ? 'bg-red-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                  {admissionInfo.status}
                </span>
              </div>


              <h3 className="text-base font-bold text-slate-900">
                {admissionInfo.isAdmitted
                  ? `${admissionInfo.ward} • ${admissionInfo.bed}`
                  : 'No Active Inpatient Hospitalization'}
              </h3>


              <p className="text-xs text-slate-500 mt-0.5 font-medium">
                {admissionInfo.isAdmitted ? (
                  <>
                    Primary Diagnosis: <span className="font-bold text-slate-800">{admissionInfo.diagnosis || 'Clinical Observation'}</span> • Attending: <span className="font-bold text-slate-800">{dynamicDoctorName}</span>
                  </>
                ) : (
                  <>
                    Recovery Status: <span className="font-bold text-emerald-700">{admissionInfo.recoveryStatus || 'All Master Beds Released'}</span> • Attending: <span className="font-bold text-slate-800">{dynamicDoctorName}</span>
                  </>
                )}
              </p>
            </div>
          </div>


          <div className="flex items-center gap-3 self-end sm:self-auto">
            <div className="text-right hidden sm:block">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                {admissionInfo.isAdmitted ? 'Admission Time' : 'Care Pathway'}
              </span>
              <span className="text-xs font-extrabold text-slate-800 tabular-nums">
                {admissionInfo.isAdmitted ? (admissionInfo.admittedAt || 'Active Session') : 'Home Recovery'}
              </span>
            </div>
            <Link
              to="/care-messages"
              className={`px-4 py-2.5 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center gap-2 cursor-pointer ${
                admissionInfo.isAdmitted ? 'bg-slate-900 hover:bg-slate-800' : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              <Radio className="w-4 h-4 text-emerald-300 animate-pulse" />
              <span>{admissionInfo.isAdmitted ? 'Contact Nurse Station' : 'Message Doctor'}</span>
            </Link>
          </div>
        </div>
      )}



      {/* Vitals KPI Row with "Log Vitals" Action Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-red-600" />
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
              Live Biometrics & Vitals
            </h3>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 tabular-nums">
              Updated: {vitals.lastUpdated}
            </span>
          </div>


          <button
            onClick={() => setIsLogVitalsModalOpen(true)}
            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 text-red-400" />
            <span>Log Daily Vitals</span>
          </button>
        </div>


        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">Blood Pressure</span>
              <div className="w-7 h-7 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900 mt-2 tracking-tight tabular-nums">
              {vitals.systolic} / {vitals.diastolic} <span className="text-xs font-semibold text-slate-400">mmHg</span>
            </div>
            <span className={`text-[11px] font-bold mt-1.5 flex items-center gap-1 ${
              vitals.systolic > 140 ? 'text-red-600' : 'text-emerald-600'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {vitals.systolic > 140 ? 'Stage 2 Hypertension Flag' : 'Optimal Clinical Range'}
            </span>
          </div>


          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">Resting Heart Rate</span>
              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                <Heart className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900 mt-2 tracking-tight tabular-nums">
              {vitals.heartRate} <span className="text-xs font-semibold text-slate-400">BPM</span>
            </div>
            <span className={`text-[11px] font-bold mt-1.5 flex items-center gap-1 ${
              vitals.heartRate > 100 ? 'text-amber-600' : 'text-emerald-600'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {vitals.heartRate > 100 ? 'Tachycardia Alert' : 'Normal Sinus Rhythm'}
            </span>
          </div>


          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">SpO2 Oxygen</span>
              <div className="w-7 h-7 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600">
                <Droplet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900 mt-2 tracking-tight tabular-nums">
              {vitals.spo2}% <span className="text-xs font-semibold text-slate-400">Saturation</span>
            </div>
            <span className={`text-[11px] font-bold mt-1.5 flex items-center gap-1 ${
              vitals.spo2 < 95 ? 'text-red-600' : 'text-emerald-600'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {vitals.spo2 < 95 ? 'Hypoxemia Caution' : 'Healthy Room Air'}
            </span>
          </div>


          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">Blood Sugar (Fasting)</span>
              <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900 mt-2 tracking-tight tabular-nums">
              {vitals.bloodSugar} <span className="text-xs font-semibold text-slate-400">mg/dL</span>
            </div>
            <span className={`text-[11px] font-bold mt-1.5 flex items-center gap-1 ${
              vitals.bloodSugar > 125 ? 'text-red-600' : 'text-emerald-600'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {vitals.bloodSugar > 125 ? 'Elevated Glycemic Alert' : 'Target Glycemic Index'}
            </span>
          </div>
        </div>
      </div>



      {/* Charts & Medication Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">


        {/* 7-Day Vitals Trend */}
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">7-Day Vitals & Biometric Trend</h3>
              <p className="text-xs text-slate-500 font-medium">Continuous telemetry feed from PostgreSQL database</p>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Database Feed
            </span>
          </div>
          <div className="h-64 relative">
            <Line data={chartData} options={chartOptions} />
          </div>
        </div>


        {/* Daily Medication Regimen */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-purple-600" />
                <h3 className="text-base font-bold text-slate-900">Daily Medication Regimen</h3>
              </div>
              <span className="text-xs font-bold text-slate-500 tabular-nums">{completedCount}/{medications.length}</span>
            </div>
            <p className="text-xs text-slate-500 font-medium mb-3">Syncs directly with Doctor Prescriptions & Reminders</p>


            <button
              onClick={() => setIsAddMedModalOpen(true)}
              className="w-full mb-3 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Dose Reminder</span>
            </button>


            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {medications.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 font-medium">
                  No active prescriptions logged in PostgreSQL for this profile.
                </div>
              ) : (
                medications.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => handleToggleMed(m)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                      m.taken
                        ? 'bg-emerald-50/70 border-emerald-200 text-slate-800'
                        : 'bg-slate-50 border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="pr-2">
                      <div className={`text-xs font-bold ${m.taken ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {m.name}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                        {[m.schedule, m.meal].filter(Boolean).join(' • ')}
                      </div>
                      {m.prescribedBy && (
                        <span className="text-[9px] font-bold text-purple-600 block mt-0.5">{m.prescribedBy}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wide flex items-center gap-1 transition ${
                        m.taken
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                      }`}
                    >
                      {m.taken ? <CheckCircle2 className="w-3 h-3" /> : null}
                      {m.taken ? 'TAKEN' : 'MARK'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>


          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-red-600" />
              Adherence Score
            </div>
            <span className={`text-sm font-black tabular-nums ${adherencePercent >= 80 ? 'text-emerald-600' : 'text-amber-600'}`}>
              {adherencePercent}%
            </span>
          </div>
        </div>
      </div>



      {/* Attending Physician & Upcoming Review Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center text-red-600 font-bold">
              <Stethoscope className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                Primary Attending Physician
              </div>
              <h4 className="text-sm font-bold text-slate-900">
                {dynamicDoctorName}
              </h4>
              <p className="text-xs text-slate-500 font-medium">
                {dynamicDoctorSpecialty}
              </p>
            </div>
          </div>
          <Link
            to="/care-messages"
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shadow-xs flex items-center gap-2 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
            <span>Message Care Team</span>
          </Link>
        </div>


        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-bold">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                Upcoming Review / Queue
              </div>
              <h4 className="text-sm font-bold text-slate-900">
                {dynamicReviewTitle}
              </h4>
              <p className="text-xs text-slate-500 font-medium">
                {dynamicReviewSchedule}
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl text-xs font-bold border bg-blue-50 border-blue-200 text-blue-700">
            {opdToken?.status || 'No active token'}
          </span>
        </div>
      </div>



      {/* Modal 1: Log Daily Vitals */}
      {isLogVitalsModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-red-400">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Log Daily Health Vitals</h3>
                  <p className="text-xs text-slate-400 font-medium">Record current blood pressure & biometric readings into PostgreSQL</p>
                </div>
              </div>
              <button
                onClick={() => setIsLogVitalsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>


            <form onSubmit={handleSaveVitals} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Systolic BP (mmHg)
                  </label>
                  <input
                    type="number"
                    required
                    value={inputSystolic}
                    onChange={(e) => setInputSystolic(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Diastolic BP (mmHg)
                  </label>
                  <input
                    type="number"
                    required
                    value={inputDiastolic}
                    onChange={(e) => setInputDiastolic(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                </div>
              </div>


              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Pulse (BPM)
                  </label>
                  <input
                    type="number"
                    required
                    value={inputHeartRate}
                    onChange={(e) => setInputHeartRate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    SpO2 (%)
                  </label>
                  <input
                    type="number"
                    required
                    value={inputSpo2}
                    onChange={(e) => setInputSpo2(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Sugar (mg/dL)
                  </label>
                  <input
                    type="number"
                    required
                    value={inputBloodSugar}
                    onChange={(e) => setInputBloodSugar(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                </div>
              </div>


              <div className="pt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsLogVitalsModalOpen(false)}
                  className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Save to PostgreSQL
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* Modal 2: Add Custom Medication */}
      {isAddMedModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in duration-200">
            <div className="p-6 bg-purple-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center font-bold text-white shadow-sm">
                  <Pill className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Add Medication Reminder</h3>
                  <p className="text-xs text-purple-200 font-medium">Save to database prescription table</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddMedModalOpen(false)}
                className="text-purple-200 hover:text-white p-1.5 rounded-lg hover:bg-purple-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>


            <form onSubmit={handleAddCustomMedication} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Medication / Supplement Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Omega-3 Fish Oil 1000mg"
                  value={newMedName}
                  onChange={(e) => setNewMedName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                />
              </div>


              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Dosage
                  </label>
                  <select
                    value={newMedDosage}
                    onChange={(e) => setNewMedDosage(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                  >
                    <option value="1 Tablet">1 Tablet</option>
                    <option value="2 Tablets">2 Tablets</option>
                    <option value="1 Capsule">1 Capsule</option>
                    <option value="5 ml">5 ml Syrup</option>
                  </select>
                </div>


                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                    Timing
                  </label>
                  <select
                    value={newMedTiming}
                    onChange={(e) => setNewMedTiming(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                  >
                    <option value="Daily">Daily</option>
                    <option value="Morning">Morning</option>
                    <option value="Night">Night</option>
                    <option value="Twice Daily">Twice Daily</option>
                  </select>
                </div>
              </div>


              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Instruction
                </label>
                <select
                  value={newMedMeal}
                  onChange={(e) => setNewMedMeal(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                >
                  <option value="After Food">After Food</option>
                  <option value="Before Food">Before Food</option>
                  <option value="With Food">With Food</option>
                </select>
              </div>


              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsAddMedModalOpen(false)}
                  className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Save to PostgreSQL
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


    </div>
  );
}
