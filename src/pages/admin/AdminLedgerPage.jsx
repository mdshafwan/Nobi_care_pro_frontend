import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  FileSpreadsheet,
  Search,
  X,
  Download,
  CreditCard,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  ArrowDownRight,
  ArrowUpRight,
  Plus,
} from 'lucide-react';
import apiClient, { opsService, paymentMasterService } from '../../services/api';





ChartJS.register(ArcElement, Tooltip, Legend);





// Ledger transaction types.
// Legacy "OPD Consultation Fee" rows are not shown, same as billing.
const DEPOSIT = 'Admission Deposit';
const SETTLEMENT = 'Bill Settlement';
const REFUND = 'Deposit Refund';
const RETURN_REFUND = 'Return Refund';
const MANUAL_INCOME = 'Manual Income';
const MANUAL_EXPENSE = 'Manual Expense';



const LEDGER_TYPES = [DEPOSIT, SETTLEMENT, REFUND, RETURN_REFUND, MANUAL_INCOME, MANUAL_EXPENSE];
const REFUND_TYPES = [REFUND, RETURN_REFUND];
const MANUAL_TYPES = [MANUAL_INCOME, MANUAL_EXPENSE];
// Rows that take money out. They are stored as negative amounts.
const OUT_TYPES = [REFUND, RETURN_REFUND, MANUAL_EXPENSE];



// Filter values that cover more than one transaction type
const REFUNDS_FILTER = 'REFUNDS';
const MANUAL_FILTER = 'MANUAL';



const MAX_AMOUNT = 10000000;
const ENTRY_URL = '/api/ops/financial-ledger/manual';





const TYPE_LABELS = {
  [DEPOSIT]: 'Deposit',
  [SETTLEMENT]: 'Settlement',
  [REFUND]: 'Refund',
  [RETURN_REFUND]: 'Return refund',
  [MANUAL_INCOME]: 'Manual income',
  [MANUAL_EXPENSE]: 'Manual expense',
};





const CHART_COLORS = ['#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#64748b', '#dc2626'];





const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});





const formatINR = (value) => inrFormatter.format(Number(value) || 0);





// Money in is positive. Money out is always negative, whatever sign the row was stored with.
const signedAmount = (row) => {
  const amount = Math.abs(Number(row.amount) || 0);
  return OUT_TYPES.includes(row.transactionType) ? -amount : amount;
};





const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};





// Reads the backend's error text. Falls back to a plain message.
const errorText = (err, fallback) => {
  if (!err?.response) return 'Could not reach the backend.';
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d) => d.msg).filter(Boolean).join(' ') || fallback;
  }
  return fallback;
};





const EMPTY_FORM = {
  entryType: 'INCOME',
  amount: '',
  reason: '',
  methodCode: '',
  typeId: '',
  reference: '',
};





export default function AdminLedgerPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');





  // Live data from the backend
  const [ledgerRows, setLedgerRows] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);





  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');





  // Add entry form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);





  // Local UI toasts only. Nothing here is saved.
  const [toasts, setToasts] = useState([]);





  const chartRef = useRef(null);
  const chartInstanceRef = useRef(null);





  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);





  // ---------- Load from the backend ----------





  const loadLedger = useCallback(async () => {
    setIsLoading(true);
    const [ledgerRes, methodsRes] = await Promise.allSettled([
      opsService.getFinancialLedger(),
      paymentMasterService.getPaymentMasters(),
    ]);





    const failures = [];





    if (ledgerRes.status === 'fulfilled') {
      setLedgerRows(Array.isArray(ledgerRes.value) ? ledgerRes.value : []);
    } else {
      failures.push(`Ledger: ${errorText(ledgerRes.reason, 'could not load.')}`);
    }





    if (methodsRes.status === 'fulfilled') {
      setPaymentMethods(Array.isArray(methodsRes.value) ? methodsRes.value : []);
    } else {
      failures.push(`Payment methods: ${errorText(methodsRes.reason, 'could not load.')}`);
    }





    setPageError(failures.join(' '));
    setIsLoading(false);
  }, []);





  useEffect(() => {
    loadLedger();
  }, [loadLedger]);





  // ---------- Derived data ----------





  const methodLabelByCode = useMemo(() => {
    const map = {};
    paymentMethods.forEach((m) => {
      map[m.code] = m.label;
    });
    return map;
  }, [paymentMethods]);





  // Only active methods can be chosen for a new entry
  const methodOptions = useMemo(
    () => paymentMethods.filter((m) => m.isActive !== false),
    [paymentMethods]
  );





  // Ledger rows only, newest first
  const ledgerOnlyRows = useMemo(() => {
    return ledgerRows
      .filter((r) => LEDGER_TYPES.includes(r.transactionType))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [ledgerRows]);





  const totals = useMemo(() => {
    let collected = 0;
    let out = 0;
    ledgerOnlyRows.forEach((r) => {
      const value = signedAmount(r);
      if (value >= 0) {
        collected += value;
      } else {
        out += value;
      }
    });
    return {
      collected,
      out,
      net: collected + out,
      count: ledgerOnlyRows.length,
    };
  }, [ledgerOnlyRows]);





  // Net per payment method, including negative methods. Used for the list under the chart.
  const methodNets = useMemo(() => {
    const byMethod = {};
    ledgerOnlyRows.forEach((r) => {
      const key = r.paymentMethod || 'UNKNOWN';
      byMethod[key] = (byMethod[key] || 0) + signedAmount(r);
    });
    return Object.entries(byMethod).map(([code, value]) => ({
      code,
      label: methodLabelByCode[code] || code,
      value,
    }));
  }, [ledgerOnlyRows, methodLabelByCode]);





  // Money in per payment method. Only positive slices can be drawn in the doughnut.
  const chartSlices = useMemo(() => {
    const byMethod = {};
    ledgerOnlyRows.forEach((r) => {
      const value = signedAmount(r);
      if (value <= 0) return;
      const key = r.paymentMethod || 'UNKNOWN';
      byMethod[key] = (byMethod[key] || 0) + value;
    });
    return Object.entries(byMethod).map(([code, value]) => ({
      label: methodLabelByCode[code] || code,
      value,
    }));
  }, [ledgerOnlyRows, methodLabelByCode]);





  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return ledgerOnlyRows.filter((r) => {
      if (typeFilter === REFUNDS_FILTER) {
        if (!REFUND_TYPES.includes(r.transactionType)) return false;
      } else if (typeFilter === MANUAL_FILTER) {
        if (!MANUAL_TYPES.includes(r.transactionType)) return false;
      } else if (typeFilter !== 'all' && r.transactionType !== typeFilter) {
        return false;
      }
      if (methodFilter !== 'all' && r.paymentMethod !== methodFilter) return false;
      if (!query) return true;
      return [r.id, r.patientName, r.mrn, r.reference, r.paymentType, r.note].some(
        (value) => value && String(value).toLowerCase().includes(query)
      );
    });
  }, [ledgerOnlyRows, searchQuery, typeFilter, methodFilter]);





  const channelText = (row) => {
    const method = methodLabelByCode[row.paymentMethod] || row.paymentMethod || '—';
    return row.paymentType ? `${method} · ${row.paymentType}` : method;
  };





  const contextText = (row) => {
    if (row.admissionId) return 'Admission';
    if (row.opdTokenId) return 'OPD visit';
    return '';
  };





  // ---------- Add entry form ----------





  const selectedMethod = methodOptions.find((m) => m.code === form.methodCode);
  const activeTypes = (selectedMethod?.types || []).filter((t) => t.isActive !== false);
  const needsReference = !!selectedMethod?.requiresReference;





  const openForm = () => {
    const first = methodOptions.find((m) => m.code === 'CASH') || methodOptions[0];
    setForm({ ...EMPTY_FORM, methodCode: first?.code || '' });
    setFormError('');
    setShowForm(true);
  };





  const closeForm = () => {
    if (isSaving) return;
    setShowForm(false);
    setFormError('');
  };





  const handleSaveEntry = async (e) => {
    e.preventDefault();
    if (isSaving) return;





    const reason = form.reason.trim();
    const amount = Math.round(Number(form.amount) * 100) / 100;
    // Reference is only kept when the chosen method needs one
    const reference = needsReference ? form.reference.trim() : '';





    if (!reason) {
      setFormError('Enter a reason for this entry. Nothing was saved.');
      return;
    }
    if (reason.length > 255) {
      setFormError('The reason can be at most 255 characters. Nothing was saved.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Enter an amount above zero. Nothing was saved.');
      return;
    }
    if (amount > MAX_AMOUNT) {
      setFormError('The amount is too large. Nothing was saved.');
      return;
    }
    if (!form.methodCode) {
      setFormError('Choose a payment method. Nothing was saved.');
      return;
    }
    if (activeTypes.length > 0 && !form.typeId) {
      setFormError(`Choose a type for the ${selectedMethod?.label || ''} payment. Nothing was saved.`);
      return;
    }
    if (needsReference && !reference) {
      setFormError(`Enter the ${selectedMethod?.referenceLabel || 'reference'}. Nothing was saved.`);
      return;
    }
    if (reference.length > 100) {
      setFormError('The reference can be at most 100 characters. Nothing was saved.');
      return;
    }





    const body = {
      entryType: form.entryType,
      amount,
      reason,
      paymentMethod: form.methodCode,
      paymentTypeId: activeTypes.length > 0 ? Number(form.typeId) : null,
      reference: reference || null,
    };





    setIsSaving(true);
    setFormError('');
    try {
      const res = await apiClient.post(ENTRY_URL, body);
      const message = res?.data?.message || 'Manual entry saved.';
      setShowForm(false);
      setForm(EMPTY_FORM);
      showToast(message, 'success');
      loadLedger();
    } catch (err) {
      setFormError(errorText(err, 'The entry could not be saved. Nothing was saved.'));
    } finally {
      setIsSaving(false);
    }
  };





  // ---------- Chart ----------





  useEffect(() => {
    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
      chartInstanceRef.current = null;
    }





    if (!chartRef.current || chartSlices.length === 0) {
      return undefined;
    }





    const ctx = chartRef.current.getContext('2d');
    chartInstanceRef.current = new ChartJS(ctx, {
      type: 'doughnut',
      data: {
        labels: chartSlices.map((s) => s.label),
        datasets: [
          {
            data: chartSlices.map((s) => s.value),
            backgroundColor: chartSlices.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
            borderWidth: 2,
            borderColor: '#ffffff',
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '74%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: { size: 11, weight: '700' },
              padding: 16,
              usePointStyle: true,
              pointStyle: 'circle',
            },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              label: (context) => ` ${context.label}: ${formatINR(context.parsed)}`,
            },
          },
        },
      },
    });





    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [chartSlices]);





  // ---------- Export ----------





  const handleExportCSV = () => {
    if (filteredRows.length === 0) {
      showToast('No records to export.', 'danger');
      return;
    }





    const esc = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;





    const headers = [
      'Transaction ID',
      'Date',
      'Type',
      'Patient',
      'MRN',
      'Channel',
      'Reference',
      'Note',
      'Amount (INR)',
    ];





    const rows = filteredRows.map((r) => [
      esc(r.id),
      esc(r.createdAt || ''),
      esc(TYPE_LABELS[r.transactionType] || r.transactionType),
      esc(r.patientName || ''),
      esc(r.mrn || ''),
      esc(channelText(r)),
      esc(r.reference || ''),
      esc(r.note || ''),
      signedAmount(r).toFixed(2),
    ]);





    const csv = [headers.join(','), ...rows.map((cols) => cols.join(','))].join('\n');
    // BOM so Excel reads the ₹ sign correctly
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Hospital_Ledger_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);





    showToast('Ledger exported to CSV.', 'info');
  };





  // ---------- Render ----------





  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden font-['Plus_Jakarta_Sans',sans-serif] bg-[#FAFAF8]">





      {/* Toasts */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto bg-[#0c1a30] text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-800 flex items-center gap-3 text-xs font-semibold animate-in slide-in-from-bottom-5 duration-300"
          >
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                toast.type === 'danger'
                  ? 'bg-rose-500'
                  : toast.type === 'info'
                  ? 'bg-blue-500'
                  : 'bg-emerald-500'
              }`}
            />
            <span>{toast.message}</span>
          </div>
        ))}
      </div>





      {/* Add entry modal */}
      {showForm && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEntry}
            className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Add Manual Entry</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  For income or expenses that are not billing rows.
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="text-slate-400 hover:text-slate-600"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>





            {/* Entry type */}
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Type</span>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, entryType: 'INCOME' })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    form.entryType === 'INCOME'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Income (money in)
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, entryType: 'EXPENSE' })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    form.entryType === 'EXPENSE'
                      ? 'bg-rose-50 text-rose-700 border-rose-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Expense (money out)
                </button>
              </div>
            </div>





            {/* Amount */}
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:border-slate-400"
                placeholder="0.00"
              />
            </div>





            {/* Reason */}
            <div>
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Reason
              </label>
              <input
                type="text"
                maxLength={255}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                placeholder="For example: canteen rent received"
              />
            </div>





            {/* Payment method */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Payment method
                </label>
                <select
                  value={form.methodCode}
                  onChange={(e) =>
                    setForm({ ...form, methodCode: e.target.value, typeId: '', reference: '' })
                  }
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-slate-400"
                >
                  {methodOptions.length === 0 && <option value="">No methods</option>}
                  {methodOptions.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>





              {activeTypes.length > 0 ? (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Type
                  </label>
                  <select
                    value={form.typeId}
                    onChange={(e) => setForm({ ...form, typeId: e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-slate-400"
                  >
                    <option value="">Choose type</option>
                    {activeTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div />
              )}
            </div>





            {/* Reference: only for methods that need one */}
            {needsReference && (
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  {selectedMethod?.referenceLabel || 'Reference'}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </div>
            )}





            <p className="text-[11px] text-slate-500 font-semibold">
              Entries cannot be edited or deleted after saving. The time is the moment you save.
            </p>





            {formError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}





            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={closeForm}
                disabled={isSaving}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save entry'}
              </button>
            </div>
          </form>
        </div>
      )}





      <main className="flex-1 overflow-y-auto p-6 lg:p-8 space-y-6">





        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                Administration
              </span>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                Live Records
              </span>
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
              Hospital Operational Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Deposits, bill settlements, refunds and manual income and expenses.
            </p>
          </div>





          <div className="flex items-center gap-3 self-start sm:self-auto">
            <button
              onClick={loadLedger}
              disabled={isLoading}
              className="p-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl transition shadow-sm disabled:opacity-50"
              title="Refresh ledger"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-rose-600' : ''}`} />
            </button>





            <button
              onClick={handleExportCSV}
              className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer"
              title="Export the filtered records as CSV"
            >
              <Download className="w-4 h-4 text-slate-500" />
              <span>Export CSV</span>
            </button>





            <button
              onClick={openForm}
              disabled={isLoading || methodOptions.length === 0}
              className="px-3.5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
              title="Add a manual income or expense entry"
            >
              <Plus className="w-4 h-4" />
              <span>Add Entry</span>
            </button>
          </div>
        </div>





        {/* Page-level error */}
        {pageError && (
          <div className="flex items-start gap-2 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}





        {/* KPI cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm hover:border-emerald-200 transition">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Total Collections
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold tabular-nums text-emerald-600 mt-2">
              {formatINR(totals.collected)}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block">
              Deposits, settlements and manual income
            </span>
          </div>





          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm hover:border-rose-200 transition">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Money Out
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold tabular-nums text-rose-600 mt-2">
              {formatINR(totals.out)}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block">
              Refunds and manual expenses
            </span>
          </div>





          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm hover:border-slate-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Net Receipts
              </span>
              <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold tabular-nums text-slate-900 mt-2">
              {formatINR(totals.net)}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block">
              Money in minus money out
            </span>
          </div>





          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm hover:border-blue-200 transition">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Records
              </span>
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold tabular-nums text-slate-900 mt-2">
              {totals.count}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold mt-1 block">
              Ledger rows in total
            </span>
          </div>
        </div>





        {/* Chart and table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">





          {/* Chart */}
          <div className="lg:col-span-4 bg-white p-6 lg:p-7 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Receipts by Payment Method</h3>
              <p className="text-xs text-slate-400 mt-0.5 mb-3">Money in per method</p>
            </div>





            {chartSlices.length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-xs text-slate-400 font-medium text-center px-6">
                {ledgerOnlyRows.length === 0
                  ? 'No ledger records yet. Settled bills and manual entries will show here.'
                  : 'No money in recorded yet.'}
              </div>
            ) : (
              <div className="relative w-full h-[250px] flex items-center justify-center">
                <canvas ref={chartRef}></canvas>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-7">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Collected
                  </span>
                  <span className="text-base font-extrabold tabular-nums text-slate-900">
                    {formatINR(totals.collected)}
                  </span>
                </div>
              </div>
            )}





            {/* Net per method, including methods that are negative */}
            {methodNets.length > 0 && (
              <div className="mt-4 space-y-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  Net per method
                </span>
                {methodNets.map((m) => (
                  <div key={m.code} className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">{m.label}</span>
                    <span
                      className={`font-bold tabular-nums ${
                        m.value < 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {formatINR(m.value)}
                    </span>
                  </div>
                ))}
              </div>
            )}





            <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                Records from the billing desk and manual entries
              </span>
            </div>
          </div>





          {/* Table */}
          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">





            {/* Header and filters */}
            <div className="p-6 border-b border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Transaction History</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Newest first. Money out shows in red.
                  </p>
                </div>
                <span className="text-[11px] font-bold tabular-nums text-slate-500 uppercase tracking-wider bg-slate-50 px-3 py-1 rounded-xl border border-slate-200 self-start sm:self-auto">
                  {filteredRows.length} of {ledgerOnlyRows.length} Records
                </span>
              </div>





              <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-1">
                {/* Search */}
                <div className="relative flex-1 w-full">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by ID, patient, MRN, reference, note..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>





                {/* Method filter */}
                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-rose-600"
                >
                  <option value="all">All methods</option>
                  {paymentMethods.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.label}
                    </option>
                  ))}
                </select>





                {/* Type filter */}
                <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  {[
                    { value: 'all', label: 'All' },
                    { value: DEPOSIT, label: 'Deposits' },
                    { value: SETTLEMENT, label: 'Settlements' },
                    { value: REFUNDS_FILTER, label: 'Refunds' },
                    { value: MANUAL_FILTER, label: 'Manual' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setTypeFilter(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        typeFilter === opt.value
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>





            {/* Table body */}
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-800 font-bold uppercase text-[10px] tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="py-3.5 px-5">ID & Date</th>
                    <th className="py-3.5 px-5">Type & Patient</th>
                    <th className="py-3.5 px-5">Channel & Reference</th>
                    <th className="py-3.5 px-5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredRows.map((r) => {
                    const value = signedAmount(r);
                    const isOut = OUT_TYPES.includes(r.transactionType);
                    const isManual = MANUAL_TYPES.includes(r.transactionType);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="tabular-nums text-xs font-bold text-slate-800">{r.id}</div>
                          <div className="text-[10px] tabular-nums text-slate-400 font-medium">
                            {formatDateTime(r.createdAt)}
                          </div>
                        </td>





                        <td className="py-3.5 px-5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1 border ${
                              isOut
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : r.transactionType === SETTLEMENT
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {isOut ? (
                              <ArrowUpRight className="w-3 h-3 text-rose-600" />
                            ) : (
                              <ArrowDownRight className="w-3 h-3" />
                            )}
                            {TYPE_LABELS[r.transactionType] || r.transactionType}
                          </span>
                          <div className="font-bold text-slate-900 mt-1">{r.patientName || '—'}</div>
                          {isManual ? (
                            <div className="text-[11px] text-slate-600 font-semibold mt-0.5 whitespace-normal max-w-xs">
                              {r.note || '—'}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400 font-semibold tabular-nums">
                              {r.mrn || ''}
                              {contextText(r) && <span className="ml-2 text-slate-300">• {contextText(r)}</span>}
                            </div>
                          )}
                        </td>





                        <td className="py-3.5 px-5">
                          <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                            <CreditCard className="w-3 h-3 text-slate-400 inline" />
                            <span>{channelText(r)}</span>
                          </div>
                          {r.reference && (
                            <div className="text-[10px] text-slate-400 font-semibold tabular-nums mt-0.5">
                              Ref: {r.reference}
                            </div>
                          )}
                        </td>





                        <td
                          className={`py-3.5 px-5 text-right font-bold tabular-nums whitespace-nowrap text-sm ${
                            isOut ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {value >= 0 ? `+${formatINR(value)}` : formatINR(value)}
                        </td>
                      </tr>
                    );
                  })}





                  {!isLoading && filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-center py-12 text-slate-400 font-medium">
                        {ledgerOnlyRows.length === 0
                          ? 'No ledger records yet.'
                          : 'No records match your filters.'}
                      </td>
                    </tr>
                  )}





                  {isLoading && (
                    <tr>
                      <td colSpan={4} className="text-center py-12 text-slate-400 font-medium">
                        Loading ledger...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}