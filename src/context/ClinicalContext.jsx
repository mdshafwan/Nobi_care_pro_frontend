import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

const ClinicalContext = createContext(null);

// Initial Fallback Triage Queue (Standardized MRN & ESI Schema)
const INITIAL_TRIAGE_QUEUE = [
  {
    id: "TRIAGE-1001",
    mrn: "MRN-993821",
    name: "Safan Khan",
    patientName: "Safan Khan",
    age: 30,
    gender: "Male",
    esiLevel: "ESI-2 (Emergent)",
    esiScore: 2,
    complaint: "Substernal chest tightness & resting dyspnea",
    chiefComplaint: "Substernal chest tightness & resting dyspnea",
    arrivedAt: "10 mins ago",
    wait: "10 mins",
    time: "10:30 AM",
    aiConfidence: "94.6%",
    severity: "high",
    risk: "High Priority",
    status: "Triaged - Pending MD",
    vitals: { hr: "112 bpm", bp: "148/92", spo2: "94%", temp: "99.1 °F" }
  },
  {
    id: "TRIAGE-1002",
    mrn: "MRN-PAT-4091",
    name: "Arthur Pendelton",
    patientName: "Arthur Pendelton",
    age: 44,
    gender: "Male",
    esiLevel: "ESI-3 (Urgent)",
    esiScore: 3,
    complaint: "Acute lower abdominal quadrant pain with vomiting",
    chiefComplaint: "Acute lower abdominal quadrant pain with vomiting",
    arrivedAt: "24 mins ago",
    wait: "24 mins",
    time: "10:15 AM",
    aiConfidence: "89.2%",
    severity: "moderate",
    risk: "Moderate",
    status: "Awaiting Bed Assignment",
    vitals: { hr: "88 bpm", bp: "128/84", spo2: "98%", temp: "100.8 °F" }
  },
  {
    id: "TRIAGE-1003",
    mrn: "MRN-PAT-8812",
    name: "Marcus Vance",
    patientName: "Marcus Vance",
    age: 62,
    gender: "Male",
    esiLevel: "ESI-1 (Resuscitation)",
    esiScore: 1,
    complaint: "Sudden unilateral facial droop & expressive aphasia",
    chiefComplaint: "Sudden unilateral facial droop & expressive aphasia",
    arrivedAt: "4 mins ago",
    wait: "Immediate",
    time: "10:42 AM",
    aiConfidence: "98.1%",
    severity: "critical",
    risk: "Resuscitation Required",
    status: "ER Trauma Bay Active",
    vitals: { hr: "98 bpm", bp: "182/104", spo2: "92%", temp: "98.6 °F" }
  }
];

// Initial Fallback Admitted Inpatient Caseload
const INITIAL_ADMITTED = [
  {
    id: "CASE-0982",
    mrn: "MRN-PAT-3829",
    name: "David Chen",
    patientName: "David Chen",
    age: 51,
    gender: "Male",
    careType: "ICU Vent Step-Down",
    ward: "Cardiac Critical Care (ICU)",
    bed: "ICU-02",
    bedAssigned: "ICU-02 (Vent)",
    diagnosis: "Post-STEMI Cor-Angioplasty Stabilization",
    chiefComplaint: "Post-STEMI stabilization",
    admittedAt: "Yesterday, 18:40",
    attendingPhysician: "Dr. Sarah Jenkins, MD",
    status: "Stable",
    vitals: { hr: "72 bpm", bp: "118/74", spo2: "99%", temp: "98.4 °F" }
  },
  {
    id: "CASE-0977",
    mrn: "MRN-PAT-2918",
    name: "Amina Al-Mansoor",
    patientName: "Amina Al-Mansoor",
    age: 28,
    gender: "Female",
    careType: "Emergency Observation",
    ward: "Emergency Observation Ward",
    bed: "ER-Bay-02",
    bedAssigned: "ER-Bay-02",
    diagnosis: "Acute severe bronchial asthma exacerbation",
    chiefComplaint: "Acute severe asthma exacerbation",
    admittedAt: "Today, 06:15",
    attendingPhysician: "Dr. Sarah Jenkins, MD",
    status: "Improving",
    vitals: { hr: "84 bpm", bp: "120/78", spo2: "97%", temp: "98.7 °F" }
  }
];

// Initial Fallback SaMD Diagnostic Approval Queue
const INITIAL_APPROVAL_ITEMS = [
  {
    id: "SAMD-8821",
    patientId: "MRN-993821",
    mrn: "MRN-993821",
    patientName: "Safan Khan",
    reportTitle: "Cardiac Enzyme & Troponin-I Panel",
    assertion: "Unstable Angina vs Non-ST Myocardial Infarction",
    category: "Cardiology",
    date: "2025-02-23",
    confidence: 94.6,
    riskLevel: "High Priority",
    timestamp: "12 mins ago",
    status: "pending",
    criticalCount: 2,
    criticalFlags: ["High Sensitivity Troponin-I > 0.04 ng/mL", "Borderline CK-MB Elevation"],
    suggestedRx: {
      medication: "Atorvastatin & Aspirin Cardio Protocol",
      dosage: "80 mg stat / 81 mg daily",
      frequency: "Oral immediate loading dose",
      timing: "Night",
      meal: "After meal",
      duration: "30 Days"
    },
    differentials: [
      { name: "Acute Coronary Syndrome", probability: 78 },
      { name: "Myopericarditis", probability: 14 },
      { name: "Gastroesophageal Spasm", probability: 8 }
    ],
    ragSummary: "High sensitivity Troponin-I is mildly elevated above baseline. Immediate statin loading and antiplatelet aggregation protocol recommended."
  },
  {
    id: "SAMD-8822",
    patientId: "MRN-PAT-4091",
    mrn: "MRN-PAT-4091",
    patientName: "Arthur Pendelton",
    reportTitle: "Contrast Abdominal Pelvic CT & CBC",
    assertion: "Acute Appendicitis with Localized Peritoneal Irritation",
    category: "General Surgery",
    date: "2025-02-23",
    confidence: 89.2,
    riskLevel: "Emergent",
    timestamp: "28 mins ago",
    status: "pending",
    criticalCount: 1,
    criticalFlags: ["WBC Leukocytosis 16,400 /uL"],
    suggestedRx: {
      medication: "Ceftriaxone IV + Metronidazole",
      dosage: "1g IV / 500mg IV",
      frequency: "Single pre-op loading dose",
      timing: "Stat",
      meal: "NPO (Fasting)",
      duration: "Pre-Operative"
    },
    differentials: [
      { name: "Acute Appendicitis", probability: 84 },
      { name: "Ovarian Cyst Rupture", probability: 11 },
      { name: "Mesenteric Adenitis", probability: 5 }
    ],
    ragSummary: "Elevated inflammatory leukocytosis with localized peritoneal tenderness on physical exam. General Surgery consultation required."
  }
];

// Initial Fallback E-Prescriptions Registry
const INITIAL_MEDICATIONS = [
  {
    id: "RX-101",
    mrn: "MRN-993821",
    patientMrn: "MRN-993821",
    patientName: "Safan Khan",
    medication: "Metformin XR",
    dosage: "500 mg",
    timing: "Night",
    meal: "After dinner",
    duration: "90 Days",
    frequency: "Once daily with dinner",
    prescribedBy: "Dr. Sarah Jenkins, MD",
    doctorName: "Dr. Sarah Jenkins, MD",
    prescribedDate: "2025-02-15",
    date: "2025-02-15",
    adherence: 95,
    status: "Active",
    takenToday: true,
    remainingDays: 24
  },
  {
    id: "RX-102",
    mrn: "MRN-993821",
    patientMrn: "MRN-993821",
    patientName: "Safan Khan",
    medication: "Lisinopril",
    dosage: "10 mg",
    timing: "Morning",
    meal: "Before breakfast",
    duration: "60 Days",
    frequency: "Once every morning",
    prescribedBy: "Dr. Sarah Jenkins, MD",
    doctorName: "Dr. Sarah Jenkins, MD",
    prescribedDate: "2025-02-15",
    date: "2025-02-15",
    adherence: 88,
    status: "Active",
    takenToday: false,
    remainingDays: 18
  },
  {
    id: "RX-103",
    mrn: "MRN-993821",
    patientMrn: "MRN-993821",
    patientName: "Safan Khan",
    medication: "Atorvastatin Calcium",
    dosage: "20 mg",
    timing: "Bedtime",
    meal: "After meal",
    duration: "30 Days",
    frequency: "Once daily at bedtime",
    prescribedBy: "Dr. Sarah Jenkins, MD",
    doctorName: "Dr. Sarah Jenkins, MD",
    prescribedDate: "2025-02-20",
    date: "2025-02-20",
    adherence: 92,
    status: "Active",
    takenToday: true,
    remainingDays: 30
  }
];

// Sample Lab Ingest Panels (MRN-993821)
const SAMPLE_LAB_PANELS = [
  {
    id: "panel-1",
    title: "Comprehensive Metabolic & Lipid Panel",
    date: "2025-02-22",
    mrn: "MRN-993821",
    patientId: "MRN-993821",
    patientName: "Safan Khan",
    category: "Biochemistry",
    confidence: "98.4%",
    summary:
      "Elevation in total cholesterol and LDL particle density with borderline fasting blood glucose. Renal clearance markers remain within normal homeostatic limits.",
    biomarkers: [
      { name: "Total Cholesterol", value: 238, unit: "mg/dL", referenceRange: "< 200", flag: "high", relativeIndex: 119 },
      { name: "LDL Cholesterol", value: 162, unit: "mg/dL", referenceRange: "< 100", flag: "high", relativeIndex: 162 },
      { name: "HDL Cholesterol", value: 44, unit: "mg/dL", referenceRange: "> 40", flag: "normal", relativeIndex: 90 },
      { name: "Triglycerides", value: 185, unit: "mg/dL", referenceRange: "< 150", flag: "elevated", relativeIndex: 123 },
      { name: "Fasting Glucose", value: 118, unit: "mg/dL", referenceRange: "70 - 99", flag: "elevated", relativeIndex: 119 },
      { name: "Serum Creatinine", value: 0.95, unit: "mg/dL", referenceRange: "0.7 - 1.3", flag: "normal", relativeIndex: 73 }
    ]
  },
  {
    id: "panel-2",
    title: "Glycemic & Renal Screening Panel",
    date: "2025-02-10",
    mrn: "MRN-993821",
    patientId: "MRN-993821",
    patientName: "Safan Khan",
    category: "Endocrinology",
    confidence: "99.1%",
    summary:
      "HbA1c reflects early prediabetic spectrum. Estimated GFR demonstrates optimal glomerular filtration rate.",
    biomarkers: [
      { name: "Hemoglobin A1c", value: 6.2, unit: "%", referenceRange: "< 5.7", flag: "elevated", relativeIndex: 108 },
      { name: "eGFR", value: 98, unit: "mL/min", referenceRange: "> 60", flag: "normal", relativeIndex: 100 },
      { name: "BUN / Creatinine Ratio", value: 14, unit: "ratio", referenceRange: "10 - 20", flag: "normal", relativeIndex: 70 },
      { name: "Microalbumin (Urine)", value: 18, unit: "mg/L", referenceRange: "< 30", flag: "normal", relativeIndex: 60 }
    ]
  },
  {
    id: "panel-3",
    title: "Hepatic & Thyroid Profile",
    date: "2025-01-18",
    mrn: "MRN-993821",
    patientId: "MRN-993821",
    patientName: "Safan Khan",
    category: "Pathology",
    confidence: "97.8%",
    summary:
      "Hepatic transaminases and thyroid stimulating hormone within ideal physiological limits.",
    biomarkers: [
      { name: "ALT (Alanine Aminotransferase)", value: 28, unit: "U/L", referenceRange: "7 - 56", flag: "normal", relativeIndex: 50 },
      { name: "AST (Aspartate Aminotransferase)", value: 24, unit: "U/L", referenceRange: "10 - 40", flag: "normal", relativeIndex: 60 },
      { name: "TSH (Thyroid Stimulating)", value: 2.1, unit: "uIU/mL", referenceRange: "0.4 - 4.0", flag: "normal", relativeIndex: 52 },
      { name: "Bilirubin Total", value: 0.8, unit: "mg/dL", referenceRange: "0.2 - 1.2", flag: "normal", relativeIndex: 66 }
    ]
  }
];

export function ClinicalProvider({ children }) {
  // 1. Triage Queue (Bound to hospital_triage_queue)
  const [triageQueue, setTriageQueue] = useState(() => {
    try {
      const saved = localStorage.getItem("hospital_triage_queue");
      return saved ? JSON.parse(saved) : INITIAL_TRIAGE_QUEUE;
    } catch {
      return INITIAL_TRIAGE_QUEUE;
    }
  });

  // 2. Admitted Caseload (Bound to hospital_my_caseload)
  const [admittedPatients, setAdmittedPatients] = useState(() => {
    try {
      const saved = localStorage.getItem("hospital_my_caseload");
      return saved ? JSON.parse(saved) : INITIAL_ADMITTED;
    } catch {
      return INITIAL_ADMITTED;
    }
  });

  // 3. Discharged Inpatient Registry (Bound to hospital_recovered_archive)
  const [dischargedPatients, setDischargedPatients] = useState(() => {
    try {
      const saved = localStorage.getItem("hospital_recovered_archive");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // 4. SaMD Approvals Desk (Bound to hospital_approvals_queue)
  const [approvalDeskItems, setApprovalDeskItems] = useState(() => {
    try {
      const saved = localStorage.getItem("hospital_approvals_queue");
      return saved ? JSON.parse(saved) : INITIAL_APPROVAL_ITEMS;
    } catch {
      return INITIAL_APPROVAL_ITEMS;
    }
  });

  // 5. Doctor E-Prescriptions (Bound to hospital_prescriptions)
  const [patientMedications, setPatientMedications] = useState(() => {
    try {
      const saved = localStorage.getItem("hospital_prescriptions");
      return saved ? JSON.parse(saved) : INITIAL_MEDICATIONS;
    } catch {
      return INITIAL_MEDICATIONS;
    }
  });

  // 6. Lab OCR Panels (Bound to patient_lab_reports)
  const [sampleLabPanels, setSampleLabPanels] = useState(() => {
    try {
      const saved = localStorage.getItem("patient_lab_reports");
      return saved ? JSON.parse(saved) : SAMPLE_LAB_PANELS;
    } catch {
      return SAMPLE_LAB_PANELS;
    }
  });

  const [activeLabReport, setActiveLabReport] = useState(SAMPLE_LAB_PANELS[0]);

  // Synchronize state changes to localStorage
  useEffect(() => {
    localStorage.setItem("hospital_triage_queue", JSON.stringify(triageQueue));
  }, [triageQueue]);

  useEffect(() => {
    localStorage.setItem("hospital_my_caseload", JSON.stringify(admittedPatients));
  }, [admittedPatients]);

  useEffect(() => {
    localStorage.setItem("hospital_recovered_archive", JSON.stringify(dischargedPatients));
  }, [dischargedPatients]);

  useEffect(() => {
    localStorage.setItem("hospital_approvals_queue", JSON.stringify(approvalDeskItems));
  }, [approvalDeskItems]);

  useEffect(() => {
    localStorage.setItem("hospital_prescriptions", JSON.stringify(patientMedications));
  }, [patientMedications]);

  useEffect(() => {
    localStorage.setItem("patient_lab_reports", JSON.stringify(sampleLabPanels));
  }, [sampleLabPanels]);

  // Multi-tab storage event synchronizer
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === "hospital_triage_queue" && e.newValue) {
        setTriageQueue(JSON.parse(e.newValue));
      } else if (e.key === "hospital_my_caseload" && e.newValue) {
        setAdmittedPatients(JSON.parse(e.newValue));
      } else if (e.key === "hospital_approvals_queue" && e.newValue) {
        setApprovalDeskItems(JSON.parse(e.newValue));
      } else if (e.key === "hospital_prescriptions" && e.newValue) {
        setPatientMedications(JSON.parse(e.newValue));
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // --- Clinical Actions & Bed Master Harmonizers ---

  // 1. Enqueue patient to Triage Desk
  const addTriagePatient = useCallback((patient) => {
    const newEntry = {
      ...patient,
      id: patient.id || `TRIAGE-${Math.floor(1000 + Math.random() * 9000)}`,
      mrn: patient.mrn || `MRN-PAT-${Math.floor(1000 + Math.random() * 9000)}`,
      name: patient.name || patient.patientName || "Walk-in Patient",
      patientName: patient.name || patient.patientName || "Walk-in Patient",
      arrivedAt: "Just now",
      wait: "0 mins",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: "Triage Intake Recorded"
    };

    setTriageQueue((prev) => [newEntry, ...prev]);

    // Record in System Audit Log
    try {
      const audits = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      audits.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: "Triage Nurse / Reception Desk",
        role: "receptionist",
        action: "TRIAGE_PATIENT_ENQUEUED",
        details: `Enqueued ${newEntry.name} (${newEntry.mrn}) - ESI: ${newEntry.esiLevel || "Pending Evaluation"}`,
        status: "VERIFIED"
      });
      localStorage.setItem("hospital_audit_log", JSON.stringify(audits));
    } catch (e) {
      console.error("Audit log error:", e);
    }
  }, []);

  // 2. Admit Patient into Ward Bed & Occupy in Ward Master
  const admitPatient = useCallback((patientId, bedNumber, wardName = "General Medical Inpatient Ward") => {
    const patient = triageQueue.find((p) => p.id === patientId || p.mrn === patientId);
    if (!patient) return;

    // Remove from triage
    setTriageQueue((prev) => prev.filter((p) => p.id !== patientId && p.mrn !== patientId));

    const admissionRecord = {
      ...patient,
      id: `CASE-${Math.floor(1000 + Math.random() * 9000)}`,
      ward: wardName,
      bed: bedNumber,
      bedAssigned: bedNumber,
      admittedAt: `Today, ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      attendingPhysician: "Dr. Sarah Jenkins, MD",
      status: "Admitted - Inpatient Care"
    };

    setAdmittedPatients((prev) => [admissionRecord, ...prev]);

    // Sync to MRN-keyed patient admissions map
    try {
      const admissionsMap = JSON.parse(localStorage.getItem("hospital_patient_admissions") || "{}");
      admissionsMap[patient.mrn || "MRN-993821"] = admissionRecord;
      localStorage.setItem("hospital_patient_admissions", JSON.stringify(admissionsMap));
    } catch (e) {
      console.error("Admissions map error:", e);
    }

    // Mark bed as Occupied in Ward Master
    try {
      const wardMaster = JSON.parse(localStorage.getItem("hospital_ward_master") || "[]");
      let bedFound = false;

      const updatedWards = wardMaster.map((w) => {
        const updatedBeds = (w.beds || []).map((b) => {
          if (b.name === bedNumber || b.bedNo === bedNumber || b.id === bedNumber) {
            bedFound = true;
            return {
              ...b,
              status: "Occupied",
              patient: patient.name || patient.patientName,
              mrn: patient.mrn
            };
          }
          return b;
        });
        return { ...w, beds: updatedBeds };
      });

      if (bedFound) {
        localStorage.setItem("hospital_ward_master", JSON.stringify(updatedWards));
      }
    } catch (e) {
      console.error("Ward Master sync error:", e);
    }

    // Record Audit
    try {
      const audits = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      audits.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: "Dr. Sarah Jenkins, MD",
        role: "doctor",
        action: "PATIENT_ADMITTED_TO_WARD",
        details: `Admitted ${patient.name} (${patient.mrn}) to Bed ${bedNumber} in ${wardName}`,
        status: "VERIFIED"
      });
      localStorage.setItem("hospital_audit_log", JSON.stringify(audits));
    } catch (e) {
      console.error("Audit log error:", e);
    }
  }, [triageQueue]);

  // 3. Discharge Patient & Release Bed back to Ward Master
  const dischargePatient = useCallback((patientId, dischargeSummary = "Discharged with oral medication follow-up.") => {
    const patient = admittedPatients.find((p) => p.id === patientId || p.mrn === patientId);
    if (!patient) return;

    setAdmittedPatients((prev) => prev.filter((p) => p.id !== patientId && p.mrn !== patientId));

    const archiveRecord = {
      ...patient,
      dischargedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      dischargeDate: new Date().toISOString().split("T")[0],
      dischargeSummary,
      status: "Discharged & Recovered"
    };

    setDischargedPatients((prev) => [archiveRecord, ...prev]);

    // Clear from MRN admission map
    try {
      const admissionsMap = JSON.parse(localStorage.getItem("hospital_patient_admissions") || "{}");
      delete admissionsMap[patient.mrn];
      localStorage.setItem("hospital_patient_admissions", JSON.stringify(admissionsMap));
    } catch (e) {
      console.error("Clear admission error:", e);
    }

    // Release bed in Ward Master
    try {
      const wardMaster = JSON.parse(localStorage.getItem("hospital_ward_master") || "[]");
      const assignedBed = patient.bed || patient.bedAssigned;

      const updatedWards = wardMaster.map((w) => {
        const updatedBeds = (w.beds || []).map((b) => {
          if (b.name === assignedBed || b.bedNo === assignedBed || b.patient === patient.name) {
            return {
              ...b,
              status: "Available",
              patient: null,
              mrn: null
            };
          }
          return b;
        });
        return { ...w, beds: updatedBeds };
      });

      localStorage.setItem("hospital_ward_master", JSON.stringify(updatedWards));
    } catch (e) {
      console.error("Ward Master release error:", e);
    }

    // Record Audit
    try {
      const audits = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      audits.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: "Dr. Sarah Jenkins, MD",
        role: "doctor",
        action: "PATIENT_DISCHARGED",
        details: `Discharged ${patient.name} (${patient.mrn}) from Bed ${patient.bed || patient.bedAssigned}`,
        status: "VERIFIED"
      });
      localStorage.setItem("hospital_audit_log", JSON.stringify(audits));
    } catch (e) {
      console.error("Audit log error:", e);
    }
  }, [admittedPatients]);

  // 4. Add SaMD Approval Item (from Vision OCR or AI Assistant)
  const addApprovalItem = useCallback((item) => {
    const newItem = {
      ...item,
      id: item.id || `SAMD-${Math.floor(8000 + Math.random() * 1000)}`,
      timestamp: "Just now",
      date: new Date().toISOString().split("T")[0],
      status: "pending"
    };

    setApprovalDeskItems((prev) => [newItem, ...prev]);
  }, []);

  // 5. MD Sign-Off Recommendation & Broadcast E-Prescription
  const approveRecommendation = useCallback((itemId, physicianName = "Dr. Sarah Jenkins, MD") => {
    const target = approvalDeskItems.find((i) => i.id === itemId);
    if (!target) return;

    setApprovalDeskItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status: "approved", signedBy: physicianName } : item))
    );

    // If an Rx protocol is attached, broadcast immediately into patient E-Prescriptions
    if (target.suggestedRx) {
      const newRx = {
        id: `RX-${Date.now()}`,
        mrn: target.mrn || target.patientId || "MRN-993821",
        patientMrn: target.mrn || target.patientId || "MRN-993821",
        patientName: target.patientName || "Safan Khan",
        medication: target.suggestedRx.medication || target.suggestedRx.name || "Signed Clinical Protocol",
        dosage: target.suggestedRx.dosage || "As Directed",
        timing: target.suggestedRx.timing || "Daily",
        meal: target.suggestedRx.meal || "After meal",
        duration: target.suggestedRx.duration || "30 Days",
        frequency: target.suggestedRx.frequency || "Daily",
        prescribedBy: physicianName,
        doctorName: physicianName,
        prescribedDate: new Date().toISOString().split("T")[0],
        date: new Date().toISOString().split("T")[0],
        adherence: 100,
        status: "Active",
        takenToday: false,
        remainingDays: 30
      };

      setPatientMedications((prev) => [newRx, ...prev]);
    }

    // Record in FDA SaMD Audit Trail
    try {
      const audits = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      audits.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: physicianName,
        role: "doctor",
        action: "SAMD_PROTOCOL_MD_APPROVAL",
        details: `Approved assertion "${target.assertion || target.reportTitle}" for ${target.patientName} (${target.mrn || target.patientId})`,
        status: "VERIFIED"
      });
      localStorage.setItem("hospital_audit_log", JSON.stringify(audits));
    } catch (e) {
      console.error("Audit error:", e);
    }
  }, [approvalDeskItems]);

  // 6. MD Override Recommendation
  const overrideRecommendation = useCallback((itemId, reason, physicianName = "Dr. Sarah Jenkins, MD") => {
    setApprovalDeskItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, status: "overridden", overrideReason: reason, overriddenBy: physicianName }
          : item
      )
    );

    try {
      const audits = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      audits.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: physicianName,
        role: "doctor",
        action: "SAMD_PROTOCOL_MD_OVERRIDE",
        details: `Physician override for assertion ID ${itemId}. Clinical rationale: "${reason}"`,
        status: "VERIFIED"
      });
      localStorage.setItem("hospital_audit_log", JSON.stringify(audits));
    } catch (e) {
      console.error("Audit error:", e);
    }
  }, []);

  return (
    <ClinicalContext.Provider
      value={{
        triageQueue,
        admittedPatients,
        dischargedPatients,
        approvalDeskItems,
        patientMedications,
        sampleLabPanels,
        activeLabReport,
        setActiveLabReport,
        addTriagePatient,
        admitPatient,
        dischargePatient,
        addApprovalItem,
        approveRecommendation,
        overrideRecommendation
      }}
    >
      {children}
    </ClinicalContext.Provider>
  );
}

export function useClinical() {
  const context = useContext(ClinicalContext);
  if (!context) {
    throw new Error("useClinical must be used within a ClinicalProvider");
  }
  return context;
}