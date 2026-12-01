import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ClipboardList,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Stethoscope,
  Ticket,
  RefreshCw,
  Thermometer,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { queueService } from '../../services/api';
import ConfirmDialog from '../../components/common/ConfirmDialog';





// Duty doctors. Kept identical to ReceptionistDeskPage until the
// /api/ops/doctors-on-duty roster is wired in.
const DUTY_DOCTORS = [
  { doctor: 'Dr. Sarah Jenkins, MD', department: 'Cardiology & Internal Medicine', chamber: 'Room 302', fee: 500 },
  { doctor: 'Dr. Robert Taylor, MS', department: 'Orthopedics & Sports Medicine', chamber: 'Room 204', fee: 600 },
  { doctor: 'Dr. Emily Patel, MD', department: 'Pediatrics & Child Wellness', chamber: 'Room 108', fee: 450 },
  { doctor: 'Dr. Marcus Vance, MD', department: 'Emergency & General Medicine', chamber: 'ER Bay 01', fee: 750 },
  { doctor: 'Dr. Catherine Mitchell, MD', department: 'Family Medicine & Health Check', chamber: 'Room 102', fee: 400 },
];





const formatRupees = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;





const describeApiError = (err) => {
  const status = err?.response?.status;
  if (status === 401) return 'Your session has expired. Sign in again as receptionist.';
  if (status === 403) return 'Your account does not have permission for this action.';
  if (!err?.response) return 'Cannot reach the backend. Check that uvicorn is running on port 8000.';
  const detail = err.response.data?.detail;
  if (typeof detail === 'string') return detail;
  return `Request failed (HTTP ${status}).`;
};





const hasDoctorChoice = (preferred) => {
  const text = String(preferred || '').trim();
  if (!text) return false;
  return !/no preference|not selected/i.test(text);
};





const suggestDoctor = (req) => {
  const preferred = String(req.preferredDoctor || '');
  const exact = DUTY_DOCTORS.find((d) => preferred.includes(d.doctor));
  if (exact) return exact;





  const pick = (keyword) =>
    DUTY_DOCTORS.find((d) => d.department.toLowerCase().includes(keyword)) || DUTY_DOCTORS[0];





  const text = `${req.symptoms || ''} ${preferred}`.toLowerCase();
  if (/heart|chest|bp|pressure|cardio/.test(text)) return pick('cardiology');
  if (/bone|joint|fracture|knee|ortho/.test(text)) return pick('orthopedics');
  if (/child|pediatric|kid|baby/.test(text)) return pick('pediatrics');
  if (/accident|emergency|severe|bleeding/.test(text)) return pick('emergency');
  return pick('family');
};





const normalizeRequest = (r) => ({
  id: r.id,
  mrn: r.mrn || '',
  patientName: r.patientName || r.patient_name || 'Unknown Patient',
  phone: r.phone || '',
  symptoms: r.symptoms || '',
  preferredDoctor: r.preferredDoctor || r.preferred_doctor || '',
  doctorAssigned: r.doctorAssigned || r.doctor_assigned || '',
  urgency: r.urgency || 'NORMAL',
  status: String(r.status || 'PENDING').toUpperCase(),
  requestedAt: r.requestedAt || r.requested_at || '',
  requestedDate: r.requestedDate || r.requested_date || '',
});





export default function ReceptionistRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [opdQueue, setOpdQueue] = useState([]);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');





  // Assignment modal state
  const [selectedReq, setSelectedReq] = useState(null);
  const [chosenDoctor, setChosenDoctor] = useState(DUTY_DOCTORS[0].doctor);
  const [chosenDept, setChosenDept] = useState(DUTY_DOCTORS[0].department);
  const [chosenChamber, setChosenChamber] = useState(DUTY_DOCTORS[0].chamber);
  const [consultFee, setConsultFee] = useState(DUTY_DOCTORS[0].fee);





  // Decline confirmation state
  const [pendingDecline, setPendingDecline] = useState(null);
  const [isDeclining, setIsDeclining] = useState(false);





  // Backend is the only source of truth. No localStorage fallback.
  const loadState = useCallback(async () => {
    const [reqsRes, queueRes] = await Promise.allSettled([
      queueService.getRequests(),
      queueService.getActiveQueue(),
    ]);





    if (reqsRes.status === 'fulfilled' && Array.isArray(reqsRes.value)) {
      setRequests(reqsRes.value.map(normalizeRequest));
      setLoadError('');
    } else {
      setLoadError(describeApiError(reqsRes.reason));
    }





    if (queueRes.status === 'fulfilled' && Array.isArray(queueRes.value)) {
      setOpdQueue(queueRes.value);
    }
  }, []);





  useEffect(() => {
    loadState();
    const interval = setInterval(loadState, 4000);
    return () => clearInterval(interval);
  }, [loadState]);





  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadState();
    setTimeout(() => setIsRefreshing(false), 400);
  };





  const openAssignmentModal = (req) => {
    const suggested = suggestDoctor(req);
    setSelectedReq(req);
    setChosenDoctor(suggested.doctor);
    setChosenDept(suggested.department);
    setChosenChamber(suggested.chamber);
    setConsultFee(suggested.fee);
    setActionError('');
  };





  const handleDoctorChange = (name) => {
    setChosenDoctor(name);
    const match = DUTY_DOCTORS.find((d) => d.doctor === name);
    if (match) {
      setChosenDept(match.department);
      setChosenChamber(match.chamber);
      setConsultFee(match.fee);
    }
  };





  // Approve on the backend. If it fails, show the error and create nothing.
  const handleAssignDoctorAndQueue = async (e) => {
    e.preventDefault();
    if (!selectedReq) return;





    const fee = Number(consultFee);
    if (!chosenDoctor || !chosenChamber.trim() || !Number.isFinite(fee) || fee < 0) {
      setActionError('Choose a doctor, enter a room, and enter a valid fee.');
      return;
    }





    setIsSubmitting(true);
    setActionError('');





    try {
      await queueService.approveRequest(selectedReq.id, {
        doctor_assigned: chosenDoctor,
        department: chosenDept,
        chamber: chosenChamber.trim(),
        fee,
        priority: selectedReq.urgency || 'Routine',
      });
      setNotice(`Token issued for ${selectedReq.patientName}.`);
      setSelectedReq(null);
      await loadState();
    } catch (err) {
      setActionError(`Could not issue token: ${describeApiError(err)}`);
    } finally {
      setIsSubmitting(false);
    }
  };





  // Step 1: the Decline button only opens the confirmation dialog.
  const handleDecline = (req) => {
    setActionError('');
    setPendingDecline(req);
  };





  // Step 2: the dialog's "Yes" button sends the reject to the backend.
  const handleDeclineConfirmed = async () => {
    if (!pendingDecline) return;
    const req = pendingDecline;





    setIsDeclining(true);
    setActionError('');





    try {
      await queueService.rejectRequest(req.id);
      setNotice(`Request from ${req.patientName} declined.`);
      setPendingDecline(null);
      await loadState();
    } catch (err) {
      setPendingDecline(null);
      setActionError(`Could not decline request: ${describeApiError(err)}`);
    } finally {
      setIsDeclining(false);
    }
  };





  const handleDeclineCancelled = () => {
    if (isDeclining) return;
    setPendingDecline(null);
  };





  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      const matchTab = activeTab === 'ALL' || r.status === activeTab;
      const matchSearch =
        !q ||
        [r.patientName, r.mrn, r.symptoms, r.doctorAssigned].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      return matchTab && matchSearch;
    });
  }, [requests, activeTab, searchTerm]);





  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;





  const tabLabel = {
    PENDING: `Needs Assignment (${pendingCount})`,
    APPROVED: 'Token Issued',
    REJECTED: 'Declined',
    ALL: 'All',
  };





  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-800 antialiased p-6 lg:p-8 space-y-8 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-700 mb-1">
            <ClipboardList className="w-4 h-4 text-rose-600" />
            <span>Front Desk Reception • Incoming Patient Booking Requests</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Patient Consultation Requests & Doctor Allocation
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review patient symptoms, select an available duty doctor, and issue live OPD tokens into the queue.
          </p>
        </div>





        <button
          onClick={handleManualRefresh}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-sm hover:bg-slate-50 transition-all ${
            isRefreshing ? 'opacity-70' : ''
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Sync Requests</span>
        </button>
      </div>





      {/* Banners */}
      {loadError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{loadError} The list below may be out of date.</span>
        </div>
      )}
      {actionError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}
      {notice && !actionError && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}





      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="p-5 rounded-3xl bg-amber-50/70 border border-amber-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider">Awaiting Doctor Assignment</span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
          </div>
          <div className="text-3xl font-bold text-amber-900 mt-2 tabular-nums">{pendingCount} Requests</div>
          <span className="text-xs text-amber-700 mt-0.5 block">Patients waiting for doctor selection</span>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-sm">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Active in Queue Line</span>
          <div className="text-3xl font-bold text-teal-800 mt-2 tabular-nums">{opdQueue.length} In Line</div>
          <span className="text-xs text-slate-500 mt-0.5 block">Live OPD tokens from the database</span>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-sm">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Doctors Available</span>
          <div className="text-3xl font-bold text-slate-900 mt-2 tabular-nums">{DUTY_DOCTORS.length} Clinicians</div>
          <span className="text-xs text-slate-500 font-semibold mt-0.5 block">Roster list (live roster pending)</span>
        </div>
      </div>





      {/* Main Table */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeTab === tab
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tabLabel[tab]}
              </button>
            ))}
          </div>





          <div className="relative min-w-[280px]">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by patient name, MRN, symptom..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all bg-slate-50/50"
            />
          </div>
        </div>





        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-3.5 px-5">Patient & MRN</th>
                <th className="py-3.5 px-5">Reported Symptoms / Illness</th>
                <th className="py-3.5 px-5">Patient's Preferred Doctor</th>
                <th className="py-3.5 px-5">Requested</th>
                <th className="py-3.5 px-5">Status</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length > 0 ? (
                filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0">
                          {req.patientName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 block capitalize">{req.patientName}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">{req.mrn}</span>
                        </div>
                      </div>
                    </td>





                    <td className="py-4 px-5 max-w-xs">
                      <div className="flex items-start gap-1.5">
                        <Thermometer className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                        <span className="font-semibold text-slate-800">{req.symptoms}</span>
                      </div>
                    </td>





                    <td className="py-4 px-5">
                      {hasDoctorChoice(req.preferredDoctor) ? (
                        <span className="font-semibold text-slate-800">{req.preferredDoctor}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          No doctor chosen — needs assignment
                        </span>
                      )}
                    </td>





                    <td className="py-4 px-5 text-slate-500 tabular-nums">
                      {req.requestedAt}
                      {req.requestedDate && <span className="block text-[10px] text-slate-400">{req.requestedDate}</span>}
                    </td>





                    <td className="py-4 px-5">
                      {req.status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3 text-amber-600" />
                          Awaiting Doctor
                        </span>
                      )}
                      {req.status === 'APPROVED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Token Issued{req.doctorAssigned ? ` • ${req.doctorAssigned}` : ''}
                        </span>
                      )}
                      {req.status === 'REJECTED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800">
                          <XCircle className="w-3 h-3 text-rose-600" />
                          Declined
                        </span>
                      )}
                    </td>





                    <td className="py-4 px-5 text-right">
                      {req.status === 'PENDING' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => openAssignmentModal(req)}
                            className="px-3.5 py-1.5 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                            <span>Select Doctor & Queue</span>
                          </button>
                          <button
                            onClick={() => handleDecline(req)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 font-bold text-xs hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Decline this request"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    No consultation requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>





      {/* Assignment Modal */}
      {selectedReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Assign Doctor & Issue Token</h3>
                  <p className="text-xs text-slate-500">
                    Patient: <span className="font-semibold text-slate-800 capitalize">{selectedReq.patientName}</span> ({selectedReq.mrn})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedReq(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>





            <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-100 text-xs space-y-1">
              <span className="font-bold text-rose-900 block">Patient's Reported Illness / Symptoms:</span>
              <p className="text-slate-700 italic">"{selectedReq.symptoms}"</p>
            </div>





            <form onSubmit={handleAssignDoctorAndQueue} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Select Available Duty Doctor</label>
                <select
                  value={chosenDoctor}
                  onChange={(e) => handleDoctorChange(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                >
                  {DUTY_DOCTORS.map((d) => (
                    <option key={d.doctor} value={d.doctor}>
                      {d.doctor} — {d.department} ({d.chamber})
                    </option>
                  ))}
                </select>
              </div>





              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Chamber / Room</label>
                  <input
                    type="text"
                    value={chosenChamber}
                    onChange={(e) => setChosenChamber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Consultation Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={consultFee}
                    onChange={(e) => setConsultFee(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">{formatRupees(consultFee)}</span>
                </div>
              </div>





              <div className="p-3.5 rounded-2xl bg-teal-50/80 border border-teal-200 text-xs text-teal-950 flex items-center gap-2.5">
                <Ticket className="w-4 h-4 text-teal-700 shrink-0" />
                <span>Issues a token in the database and places the patient in the live queue.</span>
              </div>





              {actionError && <p className="text-xs text-rose-700">{actionError}</p>}





              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedReq(null)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800 transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Issuing Token...</span>
                    </>
                  ) : (
                    <span>Assign Doctor & Place in Queue</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}





      {/* Decline Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingDecline)}
        title="Decline this request?"
        message={
          pendingDecline
            ? `Decline the consultation request from ${pendingDecline.patientName} (${pendingDecline.mrn}). The patient will be able to book again.`
            : ''
        }
        confirmLabel="Yes, decline"
        cancelLabel="No, keep it"
        tone="danger"
        busy={isDeclining}
        onConfirm={handleDeclineConfirmed}
        onCancel={handleDeclineCancelled}
      />
    </div>
  );
}