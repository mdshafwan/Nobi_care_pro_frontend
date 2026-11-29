import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

const FinanceContext = createContext(null);

const STORAGE_KEY = "hospital_ledger_transactions";
const AUDIT_STORAGE_KEY = "hospital_audit_log";

const INITIAL_TRANSACTIONS = [
  {
    id: "TX-9041",
    date: "Today, 10:45 AM",
    timestamp: new Date().toISOString(),
    desc: "SaMD Clinical E-Prescription Consult — Dr. Sarah Jenkins",
    description: "SaMD Clinical E-Prescription Consult — Dr. Sarah Jenkins",
    patientName: "Safan Khan",
    patientMrn: "MRN-993821",
    patientId: "MRN-993821",
    amount: 180.0,
    type: "income",
    category: "AI E-Rx Verification",
    accountName: "Direct Patient Revenue",
    paymentMethod: "Electronic Card",
    status: "cleared",
    createdBy: "DOC-482910 (Dr. Sarah Jenkins)"
  },
  {
    id: "TX-9040",
    date: "Today, 09:15 AM",
    timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
    desc: "Emergency Bay Trauma Admission & Telemetry Hookup",
    description: "Emergency Bay Trauma Admission & Telemetry Hookup",
    patientName: "Marcus Vance",
    patientMrn: "MRN-330192",
    patientId: "MRN-330192",
    amount: 1250.0,
    type: "income",
    category: "ER Inpatient Care",
    accountName: "Trauma Care Settlement",
    paymentMethod: "Insurance Pre-Auth",
    status: "cleared",
    createdBy: "REC-104288 (Maria Chen)"
  },
  {
    id: "TX-9039",
    date: "Yesterday",
    timestamp: new Date(Date.now() - 86400000).toISOString(),
    desc: "Cloud GPU Inference & SaMD AI Model Cluster Lease",
    description: "Cloud GPU Inference & SaMD AI Model Cluster Lease",
    patientName: "Nobi Systems Infrastructure",
    patientMrn: "SYSTEM",
    patientId: "SYSTEM",
    amount: 420.5,
    type: "expense",
    category: "Inference Compute",
    accountName: "Operational Infrastructure",
    paymentMethod: "Corporate Wire",
    status: "cleared",
    createdBy: "SEC-990184 (Eleanor Sterling)"
  },
  {
    id: "TX-9038",
    date: "Yesterday",
    timestamp: new Date(Date.now() - 86400000 * 1.5).toISOString(),
    desc: "Comprehensive Metabolic & Lipid OCR Processing Fee",
    description: "Comprehensive Metabolic & Lipid OCR Processing Fee",
    patientName: "Safan Khan",
    patientMrn: "MRN-993821",
    patientId: "MRN-993821",
    amount: 85.0,
    type: "income",
    category: "Diagnostic OCR",
    accountName: "Direct Patient Revenue",
    paymentMethod: "Cash / Desk POS",
    status: "cleared",
    createdBy: "REC-104288 (Maria Chen)"
  }
];

export function FinanceProvider({ children }) {
  const [transactions, setTransactions] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn("Failed to load ledger transactions from storage:", e);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_TRANSACTIONS));
    return INITIAL_TRANSACTIONS;
  });

  // Cross-tab and intra-window state synchronization
  useEffect(() => {
    const syncFromStorage = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setTransactions(parsed);
          }
        }
      } catch (e) {
        console.error("Ledger storage sync error:", e);
      }
    };

    window.addEventListener("storage", syncFromStorage);
    window.addEventListener("hospital_ledger_sync", syncFromStorage);

    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener("hospital_ledger_sync", syncFromStorage);
    };
  }, []);

  const saveTransactions = useCallback((updatedList) => {
    setTransactions(updatedList);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedList));
      window.dispatchEvent(new Event("hospital_ledger_sync"));
    } catch (e) {
      console.error("Failed to persist ledger transactions:", e);
    }
  }, []);

  const logAudit = useCallback((action, details, user = "Finance Engine") => {
    try {
      const logs = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || "[]");
      const entry = {
        id: `AUD-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        timestamp: new Date().toISOString(),
        user,
        role: "admin",
        action,
        details,
        status: "logged"
      };
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify([entry, ...logs.slice(0, 99)]));
      window.dispatchEvent(new Event("hospital_audit_sync"));
    } catch (e) {
      console.warn("Audit log error:", e);
    }
  }, []);

  const addTransaction = useCallback((tx) => {
    const parsedAmount = parseFloat(tx.amount) || 0;
    const now = new Date();
    const formattedDate = `${now.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`;

    const newTx = {
      id: tx.id || `TX-${Math.floor(9200 + Math.random() * 800)}`,
      date: tx.date || formattedDate,
      timestamp: now.toISOString(),
      desc: tx.desc || tx.description || "General Ledger Entry",
      description: tx.description || tx.desc || "General Ledger Entry",
      patientName: tx.patientName || "General / Facility",
      patientMrn: tx.patientMrn || tx.mrn || tx.patientId || "N/A",
      patientId: tx.patientId || tx.patientMrn || tx.mrn || "N/A",
      amount: parsedAmount,
      type: tx.type === "expense" ? "expense" : "income",
      category: tx.category || (tx.type === "expense" ? "Operational Expense" : "Clinical Service"),
      accountName: tx.accountName || (tx.type === "expense" ? "Hospital Operating Reserve" : "Direct Patient Revenue"),
      paymentMethod: tx.paymentMethod || "Electronic Settlement",
      status: tx.status || "cleared",
      createdBy: tx.createdBy || "System Ledger Engine"
    };

    setTransactions((prev) => {
      const updated = [newTx, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        window.dispatchEvent(new Event("hospital_ledger_sync"));
      } catch (e) {
        console.error("Storage write error:", e);
      }
      return updated;
    });

    logAudit(
      "LEDGER_ENTRY_RECORDED",
      `Recorded ${newTx.type.toUpperCase()} of $${newTx.amount.toFixed(2)} [${newTx.id}] — ${newTx.desc}`,
      newTx.createdBy
    );

    return newTx;
  }, [logAudit]);

  const updateTransactionStatus = useCallback((id, status) => {
    setTransactions((prev) => {
      const updated = prev.map((t) => (t.id === id ? { ...t, status } : t));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        window.dispatchEvent(new Event("hospital_ledger_sync"));
      } catch (e) {
        console.error("Storage write error:", e);
      }
      return updated;
    });
    logAudit("LEDGER_STATUS_MODIFIED", `Updated transaction ${id} status to ${status}`);
  }, [logAudit]);

  const totalRevenue = transactions
    .filter((t) => t.type === "income" && t.status !== "voided")
    .reduce((acc, t) => acc + (parseFloat(t.amount) || 0), 0);

  const totalExpenses = transactions
    .filter((t) => t.type === "expense" && t.status !== "voided")
    .reduce((acc, t) => acc + (parseFloat(t.amount) || 0), 0);

  const netOperatingIncome = totalRevenue - totalExpenses;

  const pendingSettlementsCount = transactions.filter(
    (t) => t.status === "pending" || t.status === "processing"
  ).length;

  return (
    <FinanceContext.Provider
      value={{
        transactions,
        addTransaction,
        updateTransactionStatus,
        saveTransactions,
        totalRevenue,
        totalExpenses,
        netOperatingIncome,
        pendingSettlementsCount
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) {
    throw new Error("useFinance must be used within a FinanceProvider");
  }
  return context;
}