import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Send,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
  Bot,
  User,
  Copy,
  Check,
  Trash2,
  FileText,
  HeartPulse,
  Activity,
  ShieldCheck,
  Stethoscope,
  Building2,
  ClipboardList,
  Layers,
  Ticket,
  DoorOpen,
  DollarSign,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { aiService, opsService, queueService, clinicalService } from '../../services/api';

export default function AiAssistantPage() {
  const { currentRole, currentUserProfile, user, currentUser, activeRoleView } = useAuth();
  const activeUser = user || currentUser;

  const role = (activeRoleView || currentRole || activeUser?.role || localStorage.getItem('hospital_role') || 'patient').toLowerCase();
  const isDoctor = role === 'doctor' || role === 'nurse' || role === 'clinical';
  const isReceptionist = role === 'receptionist';
  const isAdmin = role === 'admin' || role === 'super_admin';
  const isPatient = role === 'patient';

  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [toast, setToast] = useState(null);
  const chatBottomRef = useRef(null);

  // Dynamic context extracted from HMS contracts & API
  const [groundedContext, setGroundedContext] = useState({
    patientMrn: 'MRN-459220',
    patientName: 'Safan Khan',
    latestVitals: { bp: '118/76', hr: '72 bpm', spo2: '99%', sugar: '104 mg/dL', updated: 'Today, 08:30 AM' },
    activeMeds: ['Atorvastatin 20mg (1x daily at night)', 'Metformin 500mg (2x daily with meals)', 'Amlodipine 5mg (1x daily)'],
    latestLab: { title: 'Comprehensive Metabolic & Lipid Panel', date: '2025-05-12', status: 'Pending Review', flagged: ['Cholesterol: 240 mg/dL (High)', 'Hb: 11.2 g/dL (Mild Anemia)'] },
    opdTokensCount: 14,
    wardOccupancy: '86% (43/50 Beds)',
    dutyDoctors: [
      { name: 'Dr. Sarah Jenkins, MD', dept: 'Cardiology', room: 'Room 302', tokens: '4 Available' },
      { name: 'Dr. Robert Taylor, MS', dept: 'Orthopedics', room: 'Room 204', tokens: '6 Available' },
      { name: 'Dr. Emily Patel, MD', dept: 'Pediatrics', room: 'Room 108', tokens: '2 Available' },
      { name: 'Dr. Marcus Brody, MD', dept: 'General Surgery', room: 'Room 401', tokens: 'In OT until 11:30' }
    ]
  });

  // Resolve authentic profile display name
  const resolvedDisplayName = useMemo(() => {
    if (isReceptionist) return 'Maria Chen';
    if (isDoctor) return 'Dr. Sarah Jenkins, MD';
    if (role === 'super_admin') return 'Eleanor Sterling';
    if (isAdmin) return 'Alexander Vance';
    return currentUserProfile?.name || activeUser?.name || 'Safan Khan';
  }, [isReceptionist, isDoctor, isAdmin, role, currentUserProfile, activeUser]);

  // Load grounded context from shared API and localStorage fallback
  const fetchGroundedContext = async () => {
    try {
      const userMrn = currentUserProfile?.mrn || activeUser?.mrn || 'MRN-459220';
      const userName = currentUserProfile?.name || activeUser?.name || 'Safan Khan';

      // 1. Fetch live duty doctors if available
      let liveDoctors = groundedContext.dutyDoctors;
      try {
        const docRes = await opsService.getDoctorsOnDuty();
        if (docRes?.data && Array.isArray(docRes.data) && docRes.data.length > 0) {
          liveDoctors = docRes.data.map(d => ({
            name: d.name,
            dept: d.department || d.specialty || 'General OPD',
            room: d.room || `Room ${d.roomNumber || '101'}`,
            tokens: d.availableSlots ? `${d.availableSlots} Available` : 'Available'
          }));
        }
      } catch {
        // Fallback to local
        const localDocs = JSON.parse(localStorage.getItem('hospital_duty_doctors') || '[]');
        if (localDocs.length > 0) {
          liveDoctors = localDocs.map(d => ({
            name: d.name,
            dept: d.dept || d.specialty,
            room: d.room,
            tokens: d.slots || 'Available'
          }));
        }
      }

      // 2. Fetch live beds / occupancy
      let occupancyStr = '86% (43/50 Beds)';
      try {
        const bedRes = await opsService.getBeds();
        if (bedRes?.data && Array.isArray(bedRes.data)) {
          const total = bedRes.data.length;
          const occ = bedRes.data.filter(b => b.status === 'occupied' || b.status === 'Occupied').length;
          if (total > 0) {
            occupancyStr = `${Math.round((occ / total) * 100)}% (${occ}/${total} Beds)`;
          }
        }
      } catch {
        const storedWards = JSON.parse(localStorage.getItem('hospital_ward_master') || '[]');
        let totalBeds = 0;
        let occupiedBeds = 0;
        if (Array.isArray(storedWards) && storedWards.length > 0) {
          storedWards.forEach((w) => {
            if (Array.isArray(w.beds)) {
              totalBeds += w.beds.length;
              occupiedBeds += w.beds.filter((b) => b.status === 'Occupied').length;
            }
          });
          if (totalBeds > 0) {
            occupancyStr = `${Math.round((occupiedBeds / totalBeds) * 100)}% (${occupiedBeds}/${totalBeds} Beds)`;
          }
        }
      }

      // 3. Local records for vitals, meds, labs, tokens
      const storedVitals = JSON.parse(localStorage.getItem('patient_vitals_log') || '{}');
      const storedMeds = JSON.parse(localStorage.getItem('hospital_prescriptions') || '[]');
      const storedLabs = JSON.parse(localStorage.getItem('patient_lab_reports') || '[]');
      const storedQueue = JSON.parse(localStorage.getItem('hospital_token_requests') || '[]');

      const userMeds = storedMeds.filter((m) => m.patientMrn === userMrn);
      const userLabs = storedLabs.filter((l) => l.patientMrn === userMrn || !l.patientMrn);

      setGroundedContext((prev) => ({
        ...prev,
        patientMrn: userMrn,
        patientName: userName,
        dutyDoctors: liveDoctors,
        wardOccupancy: occupancyStr,
        latestVitals: {
          bp: storedVitals.systolic ? `${storedVitals.systolic}/${storedVitals.diastolic}` : '118/76',
          hr: storedVitals.heartRate ? `${storedVitals.heartRate} bpm` : '72 bpm',
          spo2: storedVitals.spo2 ? `${storedVitals.spo2}%` : '99%',
          sugar: storedVitals.bloodSugar ? `${storedVitals.bloodSugar} mg/dL` : '104 mg/dL',
          updated: storedVitals.lastUpdated || 'Today, 08:30 AM'
        },
        activeMeds:
          userMeds.length > 0
            ? userMeds.map((m) => `${m.medication} ${m.dosage || ''} (${m.timing || 'Daily'})`)
            : prev.activeMeds,
        latestLab:
          userLabs.length > 0
            ? {
                title: userLabs[0].title || 'Comprehensive Metabolic & Lipid Panel',
                date: userLabs[0].date || '2025-05-12',
                status: userLabs[0].status || 'Analyzed',
                flagged: userLabs[0].criticalFlags || ['Total Cholesterol: 240 mg/dL', 'Hemoglobin: 11.2 g/dL']
              }
            : prev.latestLab,
        opdTokensCount: storedQueue.length || 14
      }));
    } catch (e) {
      console.warn('Could not load context from storage/API', e);
    }
  };

  useEffect(() => {
    fetchGroundedContext();
  }, [currentUserProfile, activeUser]);

  // Initial Welcome Message tailored precisely to role
  useEffect(() => {
    let initialGreeting = '';
    let citations = ['EHR Core Database', 'Clinical RAG Engine v2.4'];

    if (isDoctor) {
      initialGreeting = `Hello <strong>Dr. Sarah Jenkins</strong>. Clinical Decision Support System (CDSS) is active. Grounded with UpToDate clinical guidelines, Lexicomp drug interactions, and hospital caseload records. How may I assist your rounds or diagnostic workflow?`;
      citations = ['Lexicomp Clinical DB', 'UpToDate CDSS Guidelines'];
    } else if (isAdmin) {
      initialGreeting = `Greetings <strong>${resolvedDisplayName}</strong>. Operational Intelligence Agent is online. Grounded in live ward occupancy (${groundedContext.wardOccupancy}), OPD waitlists, and hospital revenue ledger transactions.`;
      citations = ['Hospital Ward Master', 'Double-Entry Ledger'];
    } else if (isReceptionist) {
      initialGreeting = `Hello <strong>Maria Chen</strong>. Front Desk Operational Copilot is active. I can assist with doctor room allocations, bed tariffs, OPD token tracking (${groundedContext.opdTokensCount} active tokens), and patient intake rules.`;
      citations = ['OPD Queue Directory', 'Hospital Ward Master Tariffs'];
    } else {
      initialGreeting = `Hello <strong>Safan Khan</strong>! I am your <strong>Nobi Health AI Companion</strong>. I have real-time context of your recent lab report (<em>${groundedContext.latestLab.title}</em>) and your daily vitals. Ask me anything or select a suggestion above!`;
      citations = ['EHR Lab Reports', 'Patient Telemetry Stream'];
    }

    setMessages([
      {
        id: 'init-1',
        sender: 'ai',
        timestamp: 'Just now',
        text: initialGreeting,
        isEmergency: false,
        groundingCitations: citations
      }
    ]);
  }, [isDoctor, isAdmin, isReceptionist, isPatient, resolvedDisplayName, groundedContext.wardOccupancy, groundedContext.opdTokensCount]);

  // Auto-scroll on message updates
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const showToastNotification = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  const copyToClipboard = (text, id) => {
    const cleanText = text.replace(/<[^>]*>?/gm, '');
    navigator.clipboard.writeText(cleanText);
    setCopiedId(id);
    showToastNotification('Copied to clipboard', 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const clearChat = () => {
    setMessages([
      {
        id: Date.now(),
        sender: 'ai',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `Conversation cleared. System context for <strong>${resolvedDisplayName}</strong> is ready.`,
        isEmergency: false
      }
    ]);
    showToastNotification('Chat transcript reset', 'info');
  };

  const exportTranscript = () => {
    const transcript = messages
      .map((m) => `[${m.timestamp}] ${m.sender.toUpperCase()}: ${m.text.replace(/<[^>]*>?/gm, '')}`)
      .join('\n\n');
    const blob = new Blob([transcript], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NobiCare_AI_Transcript_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToastNotification('Transcript exported successfully');
  };

  // Push critical emergency to hospital triage queue and audit log
  const dispatchEmergencyAlert = async (query) => {
    try {
      const emergencyPayload = {
        patient_mrn: groundedContext.patientMrn,
        patient_name: groundedContext.patientName,
        chief_complaint: `AI Emergency Alert: "${query.slice(0, 80)}"`,
        acuity: 'RED',
        department: 'Emergency Medicine',
        esi_score: 1,
        priority: 'emergency'
      };

      // 1. Live API Dispatch
      try {
        await queueService.createRequest(emergencyPayload);
      } catch (e) {
        console.warn('Backend offline, queueing emergency alert locally', e);
      }

      // 2. Dual-Engine LocalStorage Fallback
      const triageQueue = JSON.parse(localStorage.getItem('hospital_triage_queue') || '[]');
      const newTriageEntry = {
        mrn: groundedContext.patientMrn,
        name: groundedContext.patientName,
        complaint: `AI Emergency Alert: "${query.slice(0, 60)}"`,
        acuity: 'RED',
        esi: 1,
        risk: 'High',
        status: 'Immediate Action Required',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      triageQueue.unshift(newTriageEntry);
      localStorage.setItem('hospital_triage_queue', JSON.stringify(triageQueue));

      const auditLog = JSON.parse(localStorage.getItem('hospital_audit_log') || '[]');
      auditLog.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: resolvedDisplayName,
        role: role,
        action: 'AI_EMERGENCY_DISPATCH',
        details: `Critical guardrail triggered: ${query}`,
        status: 'CRITICAL_ALERT'
      });
      localStorage.setItem('hospital_audit_log', JSON.stringify(auditLog));
      window.dispatchEvent(new Event('storage'));
    } catch (e) {
      console.error('Error dispatching emergency state:', e);
    }
  };

  const handleSend = async (textToSend) => {
    const query = typeof textToSend === 'string' ? textToSend.trim() : inputValue.trim();
    if (!query) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      sender: 'user',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: query,
      isEmergency: false
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsTyping(true);

    const low = query.toLowerCase();
    const isEmergency = (
      low.includes('chest') ||
      low.includes('heart attack') ||
      low.includes('breath') ||
      low.includes('sweating') ||
      low.includes('collapsed') ||
      low.includes('unconscious') ||
      low.includes('stroke') ||
      low.includes('paralysis')
    );

    if (isEmergency) {
      await dispatchEmergencyAlert(query);
      const emergencyReply = `
        <div class="space-y-3">
          <div class="p-3.5 bg-rose-500/10 border-2 border-rose-500/40 rounded-2xl text-rose-950">
            <div class="flex items-center gap-2 text-rose-600 font-extrabold text-xs uppercase tracking-wider mb-1">
              <span class="animate-ping w-2 h-2 rounded-full bg-rose-600 inline-block"></span>
              <span>EMERGENCY GUARDRAIL PROTOCOL (ESI-LEVEL 1 TRIGGERED)</span>
            </div>
            <p class="text-xs font-bold text-rose-900 leading-relaxed">
              Acute symptoms indicating possible <strong>Myocardial Infarction or Severe Cardiopulmonary Distress</strong> detected.
            </p>
            <div class="mt-2.5 pt-2.5 border-t border-rose-200 text-[11px] text-rose-800 space-y-1">
              <div>• <strong>Automated Action:</strong> Alert pushed to Dr. Sarah's Emergency Triage Queue.</div>
              <div>• <strong>Action Required:</strong> Call Emergency Services (<strong>911 / 108 / +1-800-NOBI-999</strong>) immediately or proceed to ER Bay 1.</div>
              <div>• Rest comfortably in an upright position; avoid physical exertion.</div>
            </div>
          </div>
        </div>
      `;

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: emergencyReply,
          isEmergency: true,
          groundingCitations: ['AHA Emergency Protocol 2024', 'Hospital Triage ESI-1 Engine']
        }
      ]);
      setIsTyping(false);
      showToastNotification('Emergency alert triggered & dispatched to Triage Queue!', 'danger');
      return;
    }

    // Try backend AI Chat service first
    try {
      const response = await aiService.chat({
        message: query,
        role: role,
        mrn: groundedContext.patientMrn,
        context: groundedContext
      });

      if (response?.data && response.data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            sender: 'ai',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            text: response.data.reply,
            isEmergency: false,
            groundingCitations: response.data.citations || ['Clinical RAG DB', 'EHR Telemetry']
          }
        ]);
        setIsTyping(false);
        return;
      }
    } catch (apiErr) {
      console.warn('Backend AI Chat endpoint unavailable. Engaging dual-engine local reasoning heuristics.', apiErr);
    }

    // Local Grounded Reasoning Engine Fallback
    setTimeout(() => {
      let replyHtml = '';
      let citations = ['Clinical RAG DB', 'Standard Care Guidelines'];

      // Front Desk / Receptionist Queries
      if (low.includes('duty doctor') || low.includes('room') || low.includes('doctor schedule') || low.includes('schedule')) {
        replyHtml = `
          <div class="space-y-2">
            <div class="flex items-center gap-1.5 text-amber-700 font-bold text-xs">
              <span class="w-2 h-2 rounded-full bg-amber-500"></span>
              <strong>Active OPD Duty Doctor Schedule & Room Allocations</strong>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
              ${groundedContext.dutyDoctors.map(doc => `
                <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <strong class="text-slate-900 block font-bold">${doc.name}</strong>
                  <span class="text-slate-500">${doc.dept} • <strong class="text-rose-600">${doc.room}</strong></span>
                  <span class="text-[10px] text-emerald-700 font-semibold block mt-0.5 tabular-nums">${doc.tokens}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        citations = ['OPD Doctor Master Roster', 'Room Allocation DB'];
      } else if (low.includes('tariff') || low.includes('rate') || low.includes('bed charge') || low.includes('pricing')) {
        replyHtml = `
          <div class="space-y-2">
            <div class="flex items-center gap-1.5 text-slate-900 font-bold text-xs">
              <span class="w-2 h-2 rounded-full bg-blue-600"></span>
              <strong>Hospital Standard Inpatient Bed Tariffs (2025 Master Schedule)</strong>
            </div>
            <div class="text-[11px] bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-700 space-y-1.5 font-sans">
              <div class="flex justify-between border-b border-slate-200 pb-1">
                <span>General Medical Ward</span>
                <strong class="text-slate-900 tabular-nums">$150 / day</strong>
              </div>
              <div class="flex justify-between border-b border-slate-200 pb-1">
                <span>Semi-Private Twin Room</span>
                <strong class="text-slate-900 tabular-nums">$320 / day</strong>
              </div>
              <div class="flex justify-between border-b border-slate-200 pb-1">
                <span>Deluxe Single Suite</span>
                <strong class="text-slate-900 tabular-nums">$650 / day</strong>
              </div>
              <div class="flex justify-between text-rose-700 font-bold">
                <span>ICU / CCU Critical Care Bay</span>
                <strong class="tabular-nums">$950 / day</strong>
              </div>
            </div>
            <p class="text-[10px] text-slate-500">
              *Tariff includes 24/7 nursing and vital telemetry. Physician rounding fees billed separately.
            </p>
          </div>
        `;
        citations = ['Hospital Financial Tariff Master', 'Billing Operations Guide'];
      } else if (low.includes('token') || low.includes('queue') || low.includes('load balance')) {
        replyHtml = `
          <div class="space-y-2">
            <p class="text-xs text-slate-800">
              There are currently <strong class="tabular-nums">${groundedContext.opdTokensCount} active OPD tokens</strong> across outpatient counters.
            </p>
            <div class="text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-slate-700 space-y-1">
              <div>• <strong>Cardiology (Room 302):</strong> 4 waiting • Avg. wait time: <span class="tabular-nums">12 mins</span></div>
              <div>• <strong>Orthopedics (Room 204):</strong> 6 waiting • Avg. wait time: <span class="tabular-nums">18 mins</span></div>
              <div>• <strong>Pediatrics (Room 108):</strong> 2 waiting • Avg. wait time: <span class="tabular-nums">6 mins</span></div>
              <div>• <strong>Recommendation:</strong> Direct urgent walk-ins to Counter 01 for fast-track biometric intake.</div>
            </div>
          </div>
        `;
        citations = ['OPD Live Token Queue', 'Receptionist Counter Metrics'];
      }
      // Doctor-Specific Queries
      else if (low.includes('interaction') || low.includes('atorvastatin') || low.includes('clarithromycin')) {
        replyHtml = `
          <div class="space-y-2">
            <div class="flex items-center gap-1.5 text-amber-700 font-bold text-xs">
              <span class="w-2 h-2 rounded-full bg-amber-500"></span>
              <strong>Moderate CYP3A4 Drug Interaction Flagged</strong>
            </div>
            <p class="text-xs text-slate-800 leading-relaxed">
              <strong>Atorvastatin + Clarithromycin:</strong> Clarithromycin is a potent CYP3A4 inhibitor that significantly increases serum concentrations of Atorvastatin, elevating the risk of <strong>rhabdomyolysis and severe myopathy</strong>.
            </p>
            <div class="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-900">
              <strong>Clinical Recommendation:</strong> Temporarily suspend Atorvastatin therapy during the macrolide antimicrobial course, or switch to Azithromycin (non-CYP3A4 mediated) or Rosuvastatin at a reduced dosage.
            </div>
          </div>
        `;
        citations = ['Lexicomp Clinical Pharmacology', 'FDA Safety Communication'];
      } else if (low.includes('soap') || low.includes('clinical note')) {
        replyHtml = `
          <div class="space-y-2">
            <div class="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1 flex items-center justify-between">
              <span>AUTOMATED SOAP CLINICAL DRAFT</span>
              <span class="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold tabular-nums">MRN: ${groundedContext.patientMrn}</span>
            </div>
            <div class="text-[11px] text-slate-700 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div><strong>S (Subjective):</strong> Patient reports resolved mild dyspnea. Adherent to daily statin & antihypertensives. No chest tightness.</div>
              <div><strong>O (Objective):</strong> BP <span class="tabular-nums">${groundedContext.latestVitals.bp}</span>, HR <span class="tabular-nums">${groundedContext.latestVitals.hr}</span>, SpO2 <span class="tabular-nums">${groundedContext.latestVitals.spo2}</span>. Total Chol <span class="tabular-nums">240 mg/dL</span>, Hb <span class="tabular-nums">11.2 g/dL</span>.</div>
              <div><strong>A (Assessment):</strong> 1. Hyperlipidemia (ICD-10: E78.5) 2. Mild Microcytic Anemia (ICD-10: D50.9) 3. Essential HTN well controlled.</div>
              <div><strong>P (Plan):</strong> Continue Atorvastatin 20mg nocte. Add Oral Ferrous Sulfate 325mg OD with Citrus. Recheck Lipid panel & Ferritin in 8 weeks.</div>
            </div>
          </div>
        `;
        citations = ['EHR Longitudinal Data', 'ICD-10 Clinical Taxonomy'];
      }
      // Operational & Admin Queries
      else if (low.includes('bed') || low.includes('occupancy') || low.includes('capacity') || low.includes('ward')) {
        replyHtml = `
          <div class="space-y-2">
            <p class="text-xs text-slate-800">
              Current hospital bed occupancy is at <strong class="tabular-nums">${groundedContext.wardOccupancy}</strong>.
            </p>
            <div class="grid grid-cols-2 gap-2 text-[11px]">
              <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg">
                <span class="text-slate-500 block text-[10px]">ICU Ward A</span>
                <strong class="text-rose-600 tabular-nums">92% Occupied (11/12)</strong>
              </div>
              <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg">
                <span class="text-slate-500 block text-[10px]">Cardiology Ward B</span>
                <strong class="text-emerald-700 tabular-nums">65% Occupied (13/20)</strong>
              </div>
            </div>
            <p class="text-[11px] text-slate-600">
              💡 <strong>Actionable Insight:</strong> 3 step-down discharges scheduled for 14:00 will free 2 ICU beds.
            </p>
          </div>
        `;
        citations = ['Hospital Ward Master', 'Live ADT Feed'];
      }
      // Patient EHR Lab & Vitals Queries
      else if (low.includes('hemoglobin') || low.includes('hb') || low.includes('anemia') || low.includes('iron')) {
        replyHtml = `
          <div class="space-y-2">
            <p class="text-xs text-slate-800 leading-relaxed">
              Your latest lab test (<em>${groundedContext.latestLab.title}</em>) recorded your <strong>Hemoglobin at 11.2 g/dL</strong> (Standard Reference: 13.5 – 17.5 g/dL).
            </p>
            <div class="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-blue-950 text-xs space-y-1.5">
              <div class="font-bold text-blue-800 text-[11px] uppercase tracking-wider">Clinical Context</div>
              <p class="text-[11px] leading-relaxed">
                This indicates <strong>mild microcytic anemia</strong>, which can contribute to mild fatigue. Continue your prescribed iron supplementation (Ferrous Sulfate) and take with Vitamin C (such as citrus juices) to enhance absorption.
              </p>
            </div>
          </div>
        `;
        citations = [`EHR Lab Report (${groundedContext.latestLab.date})`, 'Hematology Clinical Practice Guidelines'];
      } else if (low.includes('cholesterol') || low.includes('lipid') || low.includes('ldl')) {
        replyHtml = `
          <div class="space-y-2">
            <p class="text-xs text-slate-800 leading-relaxed">
              Your Total Cholesterol is elevated at <strong class="tabular-nums">240 mg/dL</strong> (Desirable: &lt;200 mg/dL). 
            </p>
            <div class="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-amber-950 text-xs space-y-1.5">
              <div class="font-bold text-amber-800 text-[11px] uppercase tracking-wider">Management Plan</div>
              <p class="text-[11px] leading-relaxed">
                1. <strong>Medication:</strong> Continue taking <strong>Atorvastatin 20mg</strong> at bedtime as prescribed.<br/>
                2. <strong>Dietary Guidance:</strong> Adopt a Mediterranean diet rich in extra virgin olive oil, oats, and omega-3 fatty acids, and reduce saturated fats.<br/>
                3. <strong>Follow-up:</strong> Routine follow-up lipid profile recommended in 60 days.
              </p>
            </div>
          </div>
        `;
        citations = ['ACC/AHA Cardiovascular Prevention Guidelines', 'Patient EHR Active Rx'];
      } else {
        replyHtml = `
          <div class="space-y-2">
            <p class="text-xs text-slate-800 leading-relaxed">
              I have cross-referenced your query with our hospital operational knowledge base.
            </p>
            <p class="text-xs text-slate-700 leading-relaxed">
              ${
                isReceptionist
                  ? `Active OPD load is <strong class="tabular-nums">${groundedContext.opdTokensCount} tokens</strong>. All duty doctor consultation rooms are active.`
                  : `Your current telemetry confirms vital stability: <strong>BP ${groundedContext.latestVitals.bp}</strong>, <strong>HR ${groundedContext.latestVitals.hr}</strong>, and <strong>SpO2 ${groundedContext.latestVitals.spo2}</strong>.`
              }
            </p>
          </div>
        `;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: replyHtml,
          isEmergency: false,
          groundingCitations: citations
        }
      ]);
      setIsTyping(false);
    }, 450);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Role prompt presets
  const getPromptChips = () => {
    if (isDoctor) {
      return [
        { label: 'Drug Interaction: Atorvastatin + Clarithromycin', text: 'Check drug interaction between Atorvastatin and Clarithromycin' },
        { label: 'Draft SOAP Clinical Summary', text: 'Generate a standard SOAP Clinical Note for patient with hyperlipidemia and mild anemia' },
        { label: 'Differential for Acute Fever + Thrombocytopenia', text: 'What is the differential diagnosis for acute fever, arthralgia, and platelets 138k?' }
      ];
    }
    if (isAdmin) {
      return [
        { label: 'IPD Bed Occupancy Forecast', text: 'What is our current IPD bed occupancy and bottleneck wards?' },
        { label: 'Ledger & Billing Discrepancy Audit', text: 'Analyze today revenue ledger and unbilled insurance claims' },
        { label: 'NABH/HIPAA Compliance Status', text: 'Check clinical compliance logs and audit trail for anomalies' }
      ];
    }
    if (isReceptionist) {
      return [
        { label: 'Duty Doctors & Room Allocations', text: 'What is the duty doctor schedule and room allocations today?' },
        { label: 'Inpatient Bed Tariffs & Pricing', text: 'What are the current bed tariffs and daily room charges?' },
        { label: 'OPD Token Load Balance', text: 'What is the current OPD token queue load across departments?' },
        { label: 'Fast-Track Triage Criteria', text: 'What are the criteria for fast-tracking emergency walk-in patients?' }
      ];
    }
    return [
      { label: '🚨 Test Emergency: "Chest Pain"', text: 'I have severe chest tightness and breathlessness', isRed: true },
      { label: 'Explain Hemoglobin 11.2 Result', text: 'Explain my low Hemoglobin 11.2 g/dL lab report' },
      { label: 'Cholesterol 240 Diet & Statin Advice', text: 'What should I do about my Total Cholesterol of 240 mg/dL?' }
    ];
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden font-['Plus_Jakarta_Sans',sans-serif] bg-[#FAFAF8] p-6">
      {/* Toast Notification Container */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none transition-all">
          <div
            className={`${
              toast.type === 'danger'
                ? 'bg-rose-600'
                : toast.type === 'info'
                ? 'bg-[#0c1a30]'
                : 'bg-emerald-600'
            } text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2.5 pointer-events-auto border border-white/20`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-120px)]">
        {/* Left / Center Chat Console */}
        <div className="lg:col-span-8 xl:col-span-9 bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col h-full min-w-0">
          
          {/* Header Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-600 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                    {isReceptionist
                      ? 'Front Desk Operational AI Copilot'
                      : isDoctor
                      ? 'Clinical Decision Support System (CDSS)'
                      : isAdmin
                      ? 'Hospital Intelligence & Telemetry AI'
                      : 'Nobi Clinical AI Assistant'}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 uppercase tracking-wider">
                    v2.4 Grounded
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  {isReceptionist
                    ? 'Assisting with duty rosters, token routing, bed pricing, and patient intake rules'
                    : 'Contextual decision support grounded in real EHR telemetry & clinical guidelines'}
                </p>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                onClick={fetchGroundedContext}
                title="Refresh Telemetry Data"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline">Sync</span>
              </button>
              <button
                onClick={exportTranscript}
                title="Export Transcript"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span className="hidden sm:inline">Export</span>
              </button>
              <button
                onClick={clearChat}
                title="Clear Chat Stream"
                className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            </div>
          </div>

          {/* Prompt Presets Strip */}
          <div className="py-2.5 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 whitespace-nowrap mr-1">
              Suggestions:
            </span>
            {getPromptChips().map((chip, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(chip.text)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition cursor-pointer flex-shrink-0 ${
                  chip.isRed
                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/60'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Chat Messages Stream */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1 custom-scrollbar">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${
                  msg.sender === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.sender === 'ai' && (
                  <div className="w-8 h-8 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-md">
                    <Bot className="w-4 h-4 text-rose-400" />
                  </div>
                )}

                <div
                  className={`relative group max-w-xl ${
                    msg.sender === 'user'
                      ? 'bg-rose-600 text-white p-3.5 rounded-2xl rounded-tr-none text-xs leading-relaxed shadow-xs'
                      : 'bg-slate-50 border border-slate-200/90 text-slate-800 p-4 rounded-2xl rounded-tl-none text-xs leading-relaxed shadow-xs'
                  }`}
                >
                  {/* Message Body */}
                  <div
                    className="space-y-1.5"
                    dangerouslySetInnerHTML={{ __html: msg.text }}
                  />

                  {/* Grounding Source Citations (AI messages only) */}
                  {msg.sender === 'ai' && msg.groundingCitations && msg.groundingCitations.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        Grounded Sources:
                      </span>
                      {msg.groundingCitations.map((cite, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 bg-white border border-slate-200 rounded-md text-[10px] font-medium text-slate-600"
                        >
                          {cite}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Timestamp & Copy Icon */}
                  <div
                    className={`flex items-center justify-between gap-2 mt-2 pt-1 text-[10px] ${
                      msg.sender === 'user' ? 'text-rose-100' : 'text-slate-400'
                    }`}
                  >
                    <span className="tabular-nums">{msg.timestamp}</span>
                    <button
                      onClick={() => copyToClipboard(msg.text, msg.id)}
                      className="opacity-0 group-hover:opacity-100 transition p-1 hover:bg-black/10 rounded cursor-pointer"
                      title="Copy text"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                {msg.sender === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-md">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {/* Live Typing Indicator */}
            {isTyping && (
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  <Bot className="w-4 h-4 text-rose-400" />
                </div>
                <div className="bg-slate-50 border border-slate-200 px-4 py-3 rounded-2xl rounded-tl-none text-xs flex items-center space-x-1.5 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce"></span>
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce [animation-delay:0.2s]"></span>
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-bounce [animation-delay:0.4s]"></span>
                  <span className="text-[11px] font-bold text-slate-500 ml-2">Grounding hospital context & CDSS protocols...</span>
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Chat Input Controls */}
          <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isReceptionist
                  ? 'Ask doctor duty rooms, bed tariffs, OPD tokens, or admissions rules...'
                  : isDoctor
                  ? 'Ask diagnostic differentials, drug interactions, or draft clinical notes...'
                  : isAdmin
                  ? 'Query bed turnover, revenue ledger, or hospital operational bottlenecks...'
                  : 'Describe symptoms, check medication side-effects, or ask about lab results...'
              }
              className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 focus:outline-none focus:border-rose-600 focus:bg-white transition placeholder:text-slate-400 font-medium"
            />
            <button
              onClick={() => handleSend()}
              disabled={!inputValue.trim() || isTyping}
              className="px-6 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold rounded-2xl shadow-md shadow-rose-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <span>Send</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Grounded Sidebar */}
        <div className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col gap-4 overflow-y-auto custom-scrollbar">
          
          {isReceptionist ? (
            /* FRONT DESK RECEPTIONIST CONSOLE SIDEBAR */
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    Front Desk Grounding Hub
                  </h4>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </div>

              {/* Active Duty Station */}
              <div className="p-3 bg-amber-50/60 rounded-2xl border border-amber-200/70 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">
                    Active Station
                  </span>
                  <span className="text-xs font-extrabold text-slate-900">
                    Counter 03 • Admissions Lead
                  </span>
                </div>
                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold tabular-nums rounded-md">
                  REC-104288
                </span>
              </div>

              {/* OPD Queue Status */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Ticket className="w-3.5 h-3.5 text-amber-600" />
                    <span>Live OPD Token Queue</span>
                  </div>
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full tabular-nums">
                    {groundedContext.opdTokensCount} Queued
                  </span>
                </div>
                <div className="space-y-1.5 text-[11px] text-slate-600">
                  <div className="flex justify-between items-center bg-white p-2 rounded-xl border border-slate-100">
                    <span>Cardiology (Room 302)</span>
                    <strong className="text-slate-900 tabular-nums">Token #A-101</strong>
                  </div>
                  <div className="flex justify-between items-center bg-white p-2 rounded-xl border border-slate-100">
                    <span>Orthopedics (Room 204)</span>
                    <strong className="text-slate-900 tabular-nums">Token #B-104</strong>
                  </div>
                </div>
              </div>

              {/* Duty Doctors Directory */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <DoorOpen className="w-3.5 h-3.5 text-blue-600" />
                    <span>Duty Doctor Rooms</span>
                  </div>
                  <span className="text-[10px] text-slate-400">Live</span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {groundedContext.dutyDoctors.slice(0, 3).map((d, i) => (
                    <div key={i} className="bg-white p-2 rounded-xl border border-slate-100">
                      <span className="font-bold text-slate-800 block">{d.name}</span>
                      <span className="text-slate-500 text-[10px]">{d.room} • {d.dept}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Inpatient Bed Tariffs Quick Reference */}
              <div className="p-3 bg-emerald-50/40 rounded-2xl border border-emerald-100 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Standard Bed Rates</span>
                  </div>
                  <span className="text-[10px] text-emerald-700 font-bold tabular-nums">2025 Master</span>
                </div>
                <div className="text-[10px] space-y-1 text-slate-700">
                  <div className="flex justify-between">
                    <span>General Ward:</span>
                    <strong className="tabular-nums">$150/day</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Semi-Private Twin:</span>
                    <strong className="tabular-nums">$320/day</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Deluxe Single Suite:</span>
                    <strong className="tabular-nums">$650/day</strong>
                  </div>
                  <div className="flex justify-between font-bold text-rose-700">
                    <span>ICU / CCU Critical:</span>
                    <strong className="tabular-nums">$950/day</strong>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* PATIENT / CLINICAL GROUNDED EHR SIDEBAR */
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-rose-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    Grounded EHR Context
                  </h4>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </div>

              {/* Active Subject Pill */}
              <div className="mt-3.5 p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Active Patient Record
                  </span>
                  <span className="text-xs font-extrabold text-slate-900">
                    {groundedContext.patientName}
                  </span>
                </div>
                <span className="px-2 py-0.5 bg-rose-100 text-rose-700 text-[10px] font-bold tabular-nums rounded-md">
                  {groundedContext.patientMrn}
                </span>
              </div>

              {/* Context Metrics */}
              <div className="mt-4 space-y-3">
                {/* Telemetry Vitals */}
                <div className="p-3 bg-rose-50/40 rounded-2xl border border-rose-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
                      <span>Real-Time Vitals</span>
                    </div>
                    <span className="text-[10px] text-slate-400">{groundedContext.latestVitals.updated}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-white p-2 rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block">BP</span>
                      <strong className="text-slate-800 tabular-nums">{groundedContext.latestVitals.bp}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block">Pulse</span>
                      <strong className="text-slate-800 tabular-nums">{groundedContext.latestVitals.hr}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block">SpO2</span>
                      <strong className="text-emerald-700 font-bold tabular-nums">{groundedContext.latestVitals.spo2}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block">Blood Sugar</span>
                      <strong className="text-slate-800 tabular-nums">{groundedContext.latestVitals.sugar}</strong>
                    </div>
                  </div>
                </div>

                {/* Lab Reports Context */}
                <div className="p-3 bg-blue-50/40 rounded-2xl border border-blue-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Activity className="w-3.5 h-3.5 text-blue-600" />
                      <span>Latest Lab Results</span>
                    </div>
                    <span className="text-[10px] text-blue-700 font-bold bg-blue-100 px-1.5 py-0.2 rounded tabular-nums">
                      {groundedContext.latestLab.date}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    {groundedContext.latestLab.title}
                  </div>
                  <div className="space-y-1">
                    {groundedContext.latestLab.flagged.map((flag, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-[10px] font-bold text-amber-700 bg-amber-50 p-1.5 rounded-lg border border-amber-200/60 tabular-nums">
                        <AlertTriangle className="w-3 h-3 flex-shrink-0 text-amber-600" />
                        <span>{flag}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Active Prescriptions */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <ClipboardList className="w-3.5 h-3.5 text-slate-700" />
                      <span>Active Rx Regimen</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                      {groundedContext.activeMeds.length} Meds
                    </span>
                  </div>
                  <div className="space-y-1">
                    {groundedContext.activeMeds.map((med, idx) => (
                      <div key={idx} className="text-[11px] text-slate-700 bg-white p-2 rounded-xl border border-slate-100 flex items-center justify-between">
                        <span className="font-semibold truncate mr-2">• {med}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Safety & Compliance Badge */}
          <div className="bg-[#0c1a30] text-white rounded-3xl p-4 border border-slate-800 shadow-xs flex items-start gap-3">
            <div className="p-2 bg-rose-600/20 text-rose-400 rounded-xl">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h5 className="text-xs font-extrabold text-white uppercase tracking-wider">
                Clinical Safety Protocols
              </h5>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed font-normal">
                Emergency queries automatically invoke Level-1 ESI dispatch to Emergency triage. AI recommendations do not supersede certified clinician orders.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}