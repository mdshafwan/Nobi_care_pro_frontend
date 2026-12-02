import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Loader2,
  AlertTriangle,
  Trash2,
  Plus,
  CheckCircle2,
  BedDouble,
  Stethoscope,
  Wallet,
  Pencil,
} from 'lucide-react';
import { billingService, billingErrorMessage } from '../../services/billingService';


const POLL_MS = 8000;
const REASON_MAX = 255;
const CUSTOM_PRICE_MAX = 999999.99;
const RETURNABLE_TYPES = ['MEDICINE', 'INJECTION', 'IV_FLUID', 'CUSTOM'];
const REFUND_RECORD_TYPES = ['Deposit Refund', 'Return Refund'];


const RECORD_LABELS = {
  'Admission Deposit': 'Advance received',
  'Bill Settlement': 'Bill settlement',
  'Deposit Refund': 'Deposit refund',
  'Return Refund': 'Return refund',
};


const ORDER_TYPE_LABELS = {
  MEDICINE: 'Medicine',
  INJECTION: 'Injection',
  IV_FLUID: 'IV fluid',
  TEST: 'Test',
  CUSTOM: 'Custom',
};


const BALANCE_STYLES = {
  due: 'bg-amber-50 border-amber-200 text-amber-900',
  refund: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  clear: 'bg-slate-50 border-slate-200 text-slate-700',
  settled: 'bg-teal-50 border-teal-200 text-teal-900',
};


const BADGE_STYLES = {
  settled: 'bg-teal-50 text-teal-800 border-teal-200',
  active: 'bg-amber-50 text-amber-800 border-amber-200',
  discharged: 'bg-blue-50 text-blue-800 border-blue-200',
  complete: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};


const ADVANCE_BADGE = {
  DUE: { cls: 'bg-amber-50 text-amber-800 border-amber-200', text: 'Due' },
  PAID: { cls: 'bg-teal-50 text-teal-800 border-teal-200', text: 'Paid' },
  SETTLED: { cls: 'bg-slate-50 text-slate-700 border-slate-200', text: 'Settled' },
};


const INPUT_CLASS =
  'px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50/50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600';


const formatRupees = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;


const formatSigned = (value, negative = false) => {
  const abs = Math.abs(Number(value || 0)).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
  return `${negative ? '−' : ''}₹${abs}`;
};


const toCents = (value) => Math.round(Number(value || 0) * 100);
const fromCents = (cents) => cents / 100;


// Custom item prices: above zero, at most the cap, at most two decimal places.
const parseCustomPrice = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return { error: 'Enter a price.' };
  const num = Number(text);
  if (!Number.isFinite(num) || num <= 0) {
    return { error: 'The price must be above zero.' };
  }
  if (num > CUSTOM_PRICE_MAX) {
    return { error: `The price can be at most ${formatRupees(CUSTOM_PRICE_MAX)}.` };
  }
  const cents = Math.round(num * 100);
  if (Math.abs(num * 100 - cents) > 1e-6) {
    return { error: 'Use at most two decimal places for the price.' };
  }
  return { value: fromCents(cents) };
};


const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};


const methodCode = (m) => String(m?.code ?? m?.value ?? m?.method ?? '');
const methodLabel = (m) => m?.label || m?.name || methodCode(m);
const typesFor = (m) => (Array.isArray(m?.types) ? m.types : []);


const referenceLabelFor = (m) => {
  if (m?.referenceLabel) return m.referenceLabel;
  if (m?.requiresReference) return 'Reference';
  return '';
};


let lineSeq = 0;
const newPaymentLine = (method) => {
  lineSeq += 1;
  return { id: lineSeq, method, amount: '', reference: '', paymentTypeId: '' };
};


function SummaryRow({ label, value, strong = false, muted = false }) {
  return (
    <div
      className={`flex items-center justify-between gap-4 ${
        muted ? 'text-slate-400' : 'text-slate-600'
      }`}
    >
      <span className={strong ? 'font-bold text-slate-900' : ''}>{label}</span>
      <span
        className={`tabular-nums ${
          strong ? 'font-extrabold text-slate-900 text-sm' : 'font-semibold'
        }`}
      >
        {value}
      </span>
    </div>
  );
}


export default function BillingPanel({ target, options, onClose, onChanged }) {
  const isOpd = target.rowType === 'OPD_VISIT';
  const targetId = target.id;


  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmKind, setConfirmKind] = useState('record');
  const [removing, setRemoving] = useState(null); // { id, source, itemName }
  const [removeReason, setRemoveReason] = useState('');
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');


  // Custom billing: the active list, the add box, and the price change on a line.
  const [customItems, setCustomItems] = useState([]);
  const [customItemsError, setCustomItemsError] = useState('');
  const [customPick, setCustomPick] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState('');
  const [pricing, setPricing] = useState(null); // { id, source, itemName, value }
  const [pricingBusy, setPricingBusy] = useState(false);
  const [pricingError, setPricingError] = useState('');


  const methods = useMemo(
    () => (Array.isArray(options?.paymentMethods) ? options.paymentMethods : []),
    [options]
  );
  const defaultMethod = methods.length ? methodCode(methods[0]) : '';
  const methodFor = (code) => methods.find((m) => methodCode(m) === code);
  const methodNameFor = (code) => {
    const m = methodFor(code);
    return m ? methodLabel(m) : code || '';
  };
  const refundMethod = options?.refundMethod || 'CASH';
  const refundName = methodNameFor(refundMethod);


  const loadBill = useCallback(async () => {
    try {
      const data = isOpd
        ? await billingService.getOpdBill(targetId)
        : await billingService.getBill(targetId);
      setBill(data);
      setLoadError('');
    } catch (err) {
      setLoadError(billingErrorMessage(err, 'Could not load this bill.'));
    } finally {
      setLoading(false);
    }
  }, [isOpd, targetId]);


  useEffect(() => {
    loadBill();
    const interval = setInterval(loadBill, POLL_MS);
    return () => clearInterval(interval);
  }, [loadBill]);


  // The active custom list is loaded once when the panel opens.
  useEffect(() => {
    let cancelled = false;
    billingService
      .listActiveCustomItems()
      .then((items) => {
        if (cancelled) return;
        setCustomItems(Array.isArray(items) ? items : []);
        setCustomItemsError('');
      })
      .catch((err) => {
        if (cancelled) return;
        setCustomItemsError(billingErrorMessage(err, 'Could not load the custom items.'));
      });
    return () => {
      cancelled = true;
    };
  }, []);


  const isAdmissionBill = bill?.billKind === 'ADMISSION';
  const isActiveAdmission = isAdmissionBill && Boolean(bill?.isActive);
  const isSettled = Boolean(bill?.isSettled);
  const canRecord = Boolean(bill?.canRecordPayment) && !isSettled;
  const canClose = Boolean(bill?.canClose) && !isSettled;


  // Still due = bill total minus everything paid so far, never below zero.
  const stillDueCents = bill
    ? Math.max(0, toCents(bill.billTotal) - toCents(bill.paidSoFar))
    : 0;
  const paidSoFarCents = toCents(bill?.paidSoFar);
  const refundCents = toCents(bill?.refundDue);
  const depositValue = Number(bill?.depositPaid || 0);
  const paymentRecords = Array.isArray(bill?.payments) ? bill.payments : [];


  const advance = isAdmissionBill ? bill?.advance || null : null;
  const advanceStillCents = advance
    ? toCents(advance.stillDue ?? bill?.advanceDue)
    : 0;
  const advanceOpen =
    Boolean(advance) && advance.status === 'DUE' && advanceStillCents > 0 && canRecord;


  const enteredCents = lines.reduce((sum, l) => sum + toCents(l.amount), 0);
  // While the advance is not full, money goes to the advance first. The backend does the real split.
  const advanceShareCents = advanceOpen ? Math.min(enteredCents, advanceStillCents) : 0;
  const billShareCents = enteredCents - advanceShareCents;


  const mode = (() => {
    if (!bill) return 'none';
    if (isSettled) return 'settled';
    if (stillDueCents > 0 && canRecord) return 'record';
    if (stillDueCents === 0 && canClose) return 'close';
    if (stillDueCents === 0 && canRecord) return 'wait';
    return 'locked';
  })();


  const feeTokenNumber = isAdmissionBill ? bill?.opdFee?.tokenNumber : bill?.tokenNumber;
  const feeAmount = isAdmissionBill ? bill?.opdFee?.amount : bill?.fee;
  const hasFeeRow = isAdmissionBill ? Boolean(bill?.opdFee) : Boolean(bill);
  const feeCollected = isSettled || bill?.opdFee?.status === 'COLLECTED';


  // Once any money is taken (or the bill is closed), only medicines, injections, IV fluids and custom items can come off.
  const returnOnly = Boolean(bill) && (Boolean(bill.hasPayments) || isSettled);


  // Custom items can be added on an open bill. For OPD visits the backend only allows this once the consultation is complete,
  // which is the same gate payments use (canRecord / canClose).
  const canAddCustom = Boolean(bill) && !isSettled && (canRecord || canClose);


  // Custom price can be changed only while the bill is open and no payment has been taken.
  const canChangeCustomPrice = (line) =>
    Boolean(bill) &&
    !isSettled &&
    !line.billingRemoved &&
    line.orderType === 'CUSTOM' &&
    !bill.hasPayments;


  const canRemoveLine = (line) => {
    if (!bill || line.billingRemoved) return false;
    if (returnOnly) return RETURNABLE_TYPES.includes(line.orderType);
    return true;
  };


  // Refund = paid so far minus the new bill total, if above zero.
  const removeRefundCents = (line) => {
    if (!bill) return 0;
    const newTotal = toCents(bill.billTotal) - toCents(line.totalAmount);
    return Math.max(0, paidSoFarCents - newTotal);
  };


  const balanceView = (() => {
    if (!bill) return null;
    if (isSettled) {
      return { tone: 'settled', title: 'Settled', text: formatRupees(bill.billTotal) };
    }
    if (refundCents > 0) {
      return {
        tone: 'refund',
        title: isActiveAdmission ? 'Refund at settlement' : 'Refund to patient',
        text: formatRupees(bill.refundDue),
      };
    }
    if (stillDueCents > 0) {
      return {
        tone: 'due',
        title: 'Still due',
        text: formatRupees(fromCents(stillDueCents)),
      };
    }
    return {
      tone: 'clear',
      title: isAdmissionBill ? 'Covered by deposit' : 'Nothing to collect',
      text: formatRupees(0),
    };
  })();


  const headerBadge = (() => {
    if (!bill) return null;
    if (isSettled) return { cls: BADGE_STYLES.settled, text: 'Settled' };
    if (isAdmissionBill) {
      return bill.isActive
        ? { cls: BADGE_STYLES.active, text: 'Still admitted' }
        : { cls: BADGE_STYLES.discharged, text: 'Discharged' };
    }
    return { cls: BADGE_STYLES.complete, text: 'Consultation complete' };
  })();


  // Checks payment lines. Each line must be complete; the total may not exceed the cap.
  const checkLines = (lineList, capCents) => {
    if (!lineList.length) return '';
    if (!methods.length) return 'Payment options are still loading.';
    for (const l of lineList) {
      const m = methodFor(l.method);
      if (!m) return 'Choose a payment method on every line.';
      if (toCents(l.amount) <= 0) return 'Every payment line needs an amount above zero.';
      if (typesFor(m).length && !l.paymentTypeId) {
        return `Choose a type for the ${methodLabel(m)} payment.`;
      }
      const refLabel = referenceLabelFor(m);
      if (refLabel && !l.reference.trim()) {
        return `Enter the ${refLabel.toLowerCase()} for every ${methodLabel(m)} line.`;
      }
    }
    const total = lineList.reduce((sum, l) => sum + toCents(l.amount), 0);
    if (total > capCents) {
      return `The payments add up to ${formatRupees(fromCents(total))}, but only ${formatRupees(
        fromCents(capCents)
      )} is still due.`;
    }
    return '';
  };


  const recordProblem = lines.length ? checkLines(lines, stillDueCents) : '';
  const recordBlocked = busy || lines.length === 0 || Boolean(recordProblem);


  const recordButtonLabel = enteredCents > 0
    ? `Record ${formatRupees(fromCents(enteredCents))}`
    : 'Record payment';


  const recordConfirmText = (() => {
    const total = formatRupees(fromCents(enteredCents));
    if (advanceShareCents > 0 && billShareCents > 0) {
      return `${total} will be recorded: ${formatRupees(
        fromCents(advanceShareCents)
      )} to the advance and ${formatRupees(
        fromCents(billShareCents)
      )} to the bill. This cannot be undone.`;
    }
    if (advanceShareCents > 0) {
      return `${total} will be recorded as admission advance. This cannot be undone.`;
    }
    return `${total} will be recorded as bill settlement. This cannot be undone.`;
  })();


  const closeConfirmText =
    refundCents > 0
      ? `${formatRupees(bill?.refundDue)} will be refunded as ${refundName} at the desk and the bill closed. This cannot be undone.`
      : 'The bill will be closed. No payment is taken. This cannot be undone.';


  const paymentRecordText = (p) => {
    const name = methodNameFor(p.paymentMethod);
    return p.paymentType ? `${name} · ${p.paymentType}` : name;
  };


  const addLine = () => {
    setLines((prev) => [...prev, newPaymentLine(defaultMethod)]);
  };


  const updateLine = (id, patch) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };


  const removePaymentLine = (id) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  };


  const payFullBalance = () => {
    setLines([{ ...newPaymentLine(defaultMethod), amount: String(fromCents(stillDueCents)) }]);
  };


  const buildPayment = (line) => {
    const m = methodFor(line.method);
    const payment = {
      method: line.method,
      amount: fromCents(toCents(line.amount)),
      reference: referenceLabelFor(m) ? line.reference.trim() : '',
    };
    if (typesFor(m).length) {
      payment.paymentTypeId = Number(line.paymentTypeId);
    }
    return payment;
  };


  const renderLines = (lineList, patchLine, dropLine, keyPrefix) =>
    lineList.map((l) => {
      const m = methodFor(l.method);
      const refLabel = referenceLabelFor(m);
      const types = typesFor(m);
      return (
        <div
          key={`${keyPrefix}-${l.id}`}
          className="p-3 rounded-2xl bg-white border border-slate-200/80 space-y-2"
        >
          <div className="flex gap-2 items-center">
            <select
              value={l.method}
              onChange={(e) =>
                patchLine(l.id, {
                  method: e.target.value,
                  reference: '',
                  paymentTypeId: '',
                })
              }
              className={`flex-1 bg-white cursor-pointer ${INPUT_CLASS}`}
              aria-label="Payment method"
            >
              {methods.map((opt) => (
                <option key={methodCode(opt)} value={methodCode(opt)}>
                  {methodLabel(opt)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Amount"
              value={l.amount}
              onChange={(e) => patchLine(l.id, { amount: e.target.value })}
              className={`w-32 tabular-nums ${INPUT_CLASS}`}
            />
            <button
              onClick={() => dropLine(l.id)}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
              aria-label="Remove payment line"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {types.length > 0 && (
            <select
              value={l.paymentTypeId}
              onChange={(e) => patchLine(l.id, { paymentTypeId: e.target.value })}
              className={`w-full bg-white cursor-pointer ${INPUT_CLASS}`}
              aria-label="Payment type"
            >
              <option value="">Choose type</option>
              {types.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.label}
                </option>
              ))}
            </select>
          )}
          {refLabel && (
            <input
              type="text"
              placeholder={refLabel}
              value={l.reference}
              onChange={(e) => patchLine(l.id, { reference: e.target.value })}
              className={`w-full ${INPUT_CLASS}`}
            />
          )}
        </div>
      );
    });


  const submitPayments = async (payments, fallbackMessage) => {
    setConfirmOpen(false);
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = isOpd
        ? await billingService.recordOpdPayments(targetId, payments)
        : await billingService.recordAdmissionPayments(targetId, payments);
      setLines([]);
      setNotice(res?.message || fallbackMessage);
      await loadBill();
      onChanged?.();
    } catch (err) {
      setActionError(billingErrorMessage(err, 'Payment failed. Nothing was saved.'));
    } finally {
      setBusy(false);
    }
  };


  const recordPayments = () => {
    submitPayments(lines.map(buildPayment), 'Payment recorded.');
  };


  const closeBill = () => {
    submitPayments([], 'Bill closed.');
  };


  const handleConfirm = () => {
    if (confirmKind === 'close') {
      closeBill();
    } else {
      recordPayments();
    }
  };


  const openRecordConfirm = () => {
    setConfirmKind('record');
    setConfirmOpen(true);
  };


  const openCloseConfirm = () => {
    setConfirmKind('close');
    setConfirmOpen(true);
  };


  const isRemovingLine = (line) =>
    Boolean(removing) && removing.id === line.id && removing.source === line.source;


  const isPricingLine = (line) =>
    Boolean(pricing) && pricing.id === line.id && pricing.source === line.source;


  const startRemove = (line) => {
    setNotice('');
    cancelPricing();
    setRemoving({ id: line.id, source: line.source, itemName: line.itemName });
    setRemoveReason('');
    setRemoveError('');
  };


  const cancelRemove = () => {
    setRemoving(null);
    setRemoveReason('');
    setRemoveError('');
  };


  const submitRemove = async () => {
    const reason = removeReason.trim();
    if (!reason) {
      setRemoveError('Enter a reason for removing this line.');
      return;
    }
    if (reason.length > REASON_MAX) {
      setRemoveError(`Keep the reason under ${REASON_MAX} characters.`);
      return;
    }
    setRemoveBusy(true);
    setRemoveError('');
    try {
      const res =
        removing.source === 'OPD'
          ? await billingService.removeOpdLine(removing.id, reason)
          : await billingService.removeAdmissionLine(removing.id, reason);
      cancelRemove();
      setNotice(res?.message || 'Line removed.');
      await loadBill();
      onChanged?.();
    } catch (err) {
      setRemoveError(billingErrorMessage(err, 'Could not remove this line.'));
    } finally {
      setRemoveBusy(false);
    }
  };


  // Custom billing: add an item from the active list.
  const handleCustomPick = (e) => {
    const id = e.target.value;
    setCustomPick(id);
    setCustomError('');
    const item = customItems.find((i) => String(i.id) === id);
    setCustomPrice(item ? String(item.defaultPrice) : '');
  };


  const addCustomItem = async () => {
    const item = customItems.find((i) => String(i.id) === customPick);
    if (!item) {
      setCustomError('Choose an item to add.');
      return;
    }
    const parsed = parseCustomPrice(customPrice);
    if (parsed.error) {
      setCustomError(parsed.error);
      return;
    }
    setCustomBusy(true);
    setCustomError('');
    setActionError('');
    setNotice('');
    try {
      const res = isOpd
        ? await billingService.addCustomItemToOpdVisit(targetId, item.id, parsed.value)
        : await billingService.addCustomItemToAdmission(targetId, item.id, parsed.value);
      setCustomPick('');
      setCustomPrice('');
      setNotice(res?.message || `${item.itemName} added to the bill.`);
      await loadBill();
      onChanged?.();
    } catch (err) {
      setCustomError(billingErrorMessage(err, 'Could not add this item. Nothing was saved.'));
    } finally {
      setCustomBusy(false);
    }
  };


  // Custom billing: change the price on a line that is still open and has no payment.
  const startPricing = (line) => {
    setNotice('');
    cancelRemove();
    setPricing({
      id: line.id,
      source: line.source,
      itemName: line.itemName,
      value: String(line.unitPrice ?? line.totalAmount ?? ''),
    });
    setPricingError('');
  };


  const cancelPricing = () => {
    setPricing(null);
    setPricingError('');
  };


  const submitPricing = async () => {
    if (!pricing) return;
    const parsed = parseCustomPrice(pricing.value);
    if (parsed.error) {
      setPricingError(parsed.error);
      return;
    }
    const current = pricing;
    setPricingBusy(true);
    setPricingError('');
    try {
      const res =
        current.source === 'OPD'
          ? await billingService.changeOpdCustomPrice(current.id, parsed.value)
          : await billingService.changeAdmissionCustomPrice(current.id, parsed.value);
      cancelPricing();
      setNotice(res?.message || 'Price changed.');
      await loadBill();
      onChanged?.();
    } catch (err) {
      setPricingError(billingErrorMessage(err, 'Could not change the price. Nothing was changed.'));
    } finally {
      setPricingBusy(false);
    }
  };


  const showAddBox = canAddCustom;


  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-start justify-center p-4 lg:p-8 overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif]">
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200/80 flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              {isOpd ? 'OPD visit bill' : 'Admission bill'}
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 capitalize">
              {target.patientName || bill?.patientName || bill?.mrn || 'Patient'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {bill?.mrn}
              {bill && isAdmissionBill && ` • ${bill.ward} • Bed ${bill.bedNumber}`}
              {bill && isOpd && ` • Token ${bill.tokenNumber} • ${bill.doctorName || '—'}`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {headerBadge && (
              <span
                className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border ${headerBadge.cls}`}
              >
                {headerBadge.text}
              </span>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white border border-slate-200 shadow-sm text-slate-500 hover:bg-slate-50 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>


        {notice && (
          <div className="mx-6 mt-5 p-3 rounded-2xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}


        {loading && !bill && (
          <div className="p-12 text-center text-slate-400 text-xs">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading bill...
            </span>
          </div>
        )}


        {loadError && !bill && (
          <div className="m-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}


        {bill && (
          <div className="grid grid-cols-1 lg:grid-cols-3">
            {/* Left: itemised bill */}
            <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-slate-200/80">
              {isAdmissionBill && (
                <div className="px-6 pt-5 grid grid-cols-3 gap-3">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Admitted
                    </span>
                    <span className="text-xs font-semibold text-slate-800">
                      {formatDateTime(bill.admittedAt)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Discharged
                    </span>
                    <span className="text-xs font-semibold text-slate-800">
                      {bill.dischargedAt ? formatDateTime(bill.dischargedAt) : 'Not yet'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Bed days
                    </span>
                    <span className="text-xs font-semibold text-slate-800">{bill.bedDays}</span>
                  </div>
                </div>
              )}


              <div className="p-6">
                <div className="overflow-hidden rounded-2xl border border-slate-200/80">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/70 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-200">
                        <th className="py-2.5 px-4">Item</th>
                        <th className="py-2.5 px-4 text-right">Qty / Days</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {isAdmissionBill && (
                        <tr className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                              <BedDouble className="w-3.5 h-3.5 text-slate-500" />
                              Bed charge
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {bill.bedDescription} • {formatRupees(bill.bedDailyRate)} per day
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">{bill.bedDays} day(s)</td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                            {formatRupees(bill.bedCharge)}
                          </td>
                          <td className="py-3 px-4 text-right text-[11px] text-slate-400">Room</td>
                        </tr>
                      )}


                      {hasFeeRow && (
                        <tr className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                              <Stethoscope className="w-3.5 h-3.5 text-slate-500" />
                              OPD consultation fee
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              Token {feeTokenNumber || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-slate-500">1</td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                            {formatRupees(feeAmount)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`text-[11px] font-bold ${
                                feeCollected ? 'text-teal-700' : 'text-amber-700'
                              }`}
                            >
                              {feeCollected ? 'Collected' : 'Owed'}
                            </span>
                          </td>
                        </tr>
                      )}


                      {bill.orders.map((line) => {
                        const removable = canRemoveLine(line);
                        const finalAfterPayment =
                          returnOnly &&
                          !line.billingRemoved &&
                          !RETURNABLE_TYPES.includes(line.orderType);
                        const isCustomLine = line.orderType === 'CUSTOM' && !line.billingRemoved;
                        const refund = removeRefundCents(line);
                        const removeMessage =
                          refund > 0
                            ? `${formatRupees(fromCents(refund))} will be refunded as ${refundName} at the desk.`
                            : returnOnly
                              ? 'Nothing to refund. The line comes off the bill.'
                              : 'No money moves. The line comes off the bill.';
                        return (
                          <React.Fragment key={`${line.source}-${line.id}`}>
                            <tr
                              className={`hover:bg-slate-50/60 ${
                                line.billingRemoved ? 'bg-slate-50/60' : ''
                              }`}
                            >
                              <td className="py-3 px-4">
                                <span
                                  className={`block font-bold ${
                                    line.billingRemoved
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {line.itemName}
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                  {ORDER_TYPE_LABELS[line.orderType] || line.orderType} •{' '}
                                  {line.source === 'OPD' ? 'OPD' : 'Ward'}
                                </span>
                                {line.billingRemoved && (
                                  <span className="block text-[11px] text-rose-700">
                                    Removed by {line.billingRemovedBy || 'billing'}:{' '}
                                    {line.billingRemovedReason || 'no reason given'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                                {line.quantity} × {formatRupees(line.unitPrice)}
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-bold tabular-nums ${
                                  line.billingRemoved
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                {formatRupees(line.totalAmount)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="flex flex-col items-end gap-1">
                                  {removable && !isRemovingLine(line) && !isPricingLine(line) && (
                                    <button
                                      onClick={() => startRemove(line)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      {returnOnly ? 'Return' : 'Remove'}
                                    </button>
                                  )}
                                  {canChangeCustomPrice(line) &&
                                    !isRemovingLine(line) &&
                                    !isPricingLine(line) && (
                                      <button
                                        onClick={() => startPricing(line)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        Change price
                                      </button>
                                    )}
                                  {isCustomLine && bill.hasPayments && (
                                    <span className="text-[11px] font-bold text-slate-400">
                                      Locked after payment
                                    </span>
                                  )}
                                  {finalAfterPayment && (
                                    <span className="text-[11px] font-bold text-slate-400">
                                      Final after payment
                                    </span>
                                  )}
                                  {line.billingRemoved && (
                                    <span className="text-[11px] font-bold text-slate-400">Removed</span>
                                  )}
                                </div>
                              </td>
                            </tr>


                            {isRemovingLine(line) && (
                              <tr className="bg-rose-50/40">
                                <td colSpan={4} className="py-3 px-4">
                                  <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                                    <input
                                      type="text"
                                      maxLength={REASON_MAX}
                                      value={removeReason}
                                      onChange={(e) => setRemoveReason(e.target.value)}
                                      placeholder="Reason for removing this line"
                                      className={`flex-1 bg-white ${INPUT_CLASS}`}
                                    />
                                    <div className="flex gap-2">
                                      <button
                                        onClick={cancelRemove}
                                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={submitRemove}
                                        disabled={removeBusy}
                                        className="px-3 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                                      >
                                        {removeBusy
                                          ? 'Working...'
                                          : refund > 0
                                            ? 'Return and refund'
                                            : returnOnly
                                              ? 'Return line'
                                              : 'Remove line'}
                                      </button>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-2">{removeMessage}</p>
                                  {removeError && (
                                    <p className="text-[11px] text-rose-700 mt-2">{removeError}</p>
                                  )}
                                </td>
                              </tr>
                            )}


                            {isPricingLine(line) && (
                              <tr className="bg-amber-50/40">
                                <td colSpan={4} className="py-3 px-4">
                                  <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                                    <span className="text-xs font-semibold text-slate-700">New price</span>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={pricing.value}
                                      onChange={(e) =>
                                        setPricing((prev) =>
                                          prev ? { ...prev, value: e.target.value } : prev
                                        )
                                      }
                                      className={`w-40 tabular-nums bg-white ${INPUT_CLASS}`}
                                      aria-label="New price"
                                    />
                                    <div className="flex gap-2">
                                      <button
                                        onClick={cancelPricing}
                                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={submitPricing}
                                        disabled={pricingBusy}
                                        className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                                      >
                                        {pricingBusy ? 'Saving...' : 'Save price'}
                                      </button>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-2">
                                    Changes the price on this bill only. The item's default price is not changed.
                                  </p>
                                  {pricingError && (
                                    <p className="text-[11px] text-rose-700 mt-2">{pricingError}</p>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}


                      {bill.orders.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-400 text-xs">
                            No order lines yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>


                <div className="mt-5 space-y-1.5 text-xs">
                  {isAdmissionBill && (
                    <SummaryRow label="Bed charge" value={formatRupees(bill.bedCharge)} />
                  )}
                  {hasFeeRow && (
                    <SummaryRow label="OPD consultation fee" value={formatRupees(feeAmount)} />
                  )}
                  <SummaryRow label="Orders billed" value={formatRupees(bill.ordersTotal)} />
                  {Number(bill.removedTotal) > 0 && (
                    <SummaryRow
                      label="Removed lines (not charged)"
                      value={formatRupees(bill.removedTotal)}
                      muted
                    />
                  )}
                  <div className="pt-2 border-t border-slate-200">
                    <SummaryRow label="Bill total" value={formatRupees(bill.billTotal)} strong />
                  </div>
                  {Number(bill.returnRefunds) > 0 && (
                    <SummaryRow
                      label="Returned to patient"
                      value={formatSigned(bill.returnRefunds, true)}
                    />
                  )}
                </div>


                {/* Add custom item: under the bill table, open bills only */}
                {showAddBox && (
                  <div className="mt-5 p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3 text-xs">
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Add custom item
                      </span>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Pick an item from the list. The price starts at its default and can be changed before adding.
                      </p>
                    </div>


                    {customItemsError && (
                      <p className="text-[11px] text-rose-700">{customItemsError}</p>
                    )}


                    {!customItemsError && customItems.length === 0 && (
                      <p className="text-[11px] text-slate-500">
                        No active custom items. The admin adds these under System Masters, Custom Billing.
                      </p>
                    )}


                    {customItems.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_auto] gap-2 items-center">
                        <select
                          value={customPick}
                          onChange={handleCustomPick}
                          className={`w-full bg-white cursor-pointer ${INPUT_CLASS}`}
                          aria-label="Custom item"
                        >
                          <option value="">Choose an item</option>
                          {customItems.map((item) => (
                            <option key={item.id} value={String(item.id)}>
                              {item.itemName} · {formatRupees(item.defaultPrice)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Price"
                          value={customPrice}
                          onChange={(e) => {
                            setCustomPrice(e.target.value);
                            setCustomError('');
                          }}
                          disabled={!customPick}
                          className={`w-full tabular-nums bg-white disabled:opacity-60 ${INPUT_CLASS}`}
                          aria-label="Price"
                        />
                        <button
                          onClick={addCustomItem}
                          disabled={customBusy || !customPick}
                          className="px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer inline-flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          {customBusy ? 'Adding...' : 'Add to bill'}
                        </button>
                      </div>
                    )}


                    {customError && (
                      <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{customError}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>


            {/* Right: payments and closing */}
            <div className="p-6 bg-slate-50/60 space-y-5">
              <div className="space-y-1.5 text-xs">
                {isAdmissionBill && (
                  <SummaryRow
                    label={isSettled ? 'Deposit applied to bill' : 'Deposit held'}
                    value={formatRupees(depositValue)}
                  />
                )}
                <SummaryRow label="Paid so far" value={formatRupees(bill.paidSoFar)} />
                <SummaryRow
                  label="Still due"
                  value={formatRupees(fromCents(stillDueCents))}
                  strong
                />
              </div>


              {balanceView && (
                <div className={`p-4 rounded-2xl border ${BALANCE_STYLES[balanceView.tone]}`}>
                  <span className="block text-[11px] font-bold uppercase tracking-wider opacity-80">
                    {balanceView.title}
                  </span>
                  <span className="block text-2xl font-bold tabular-nums mt-1">
                    {balanceView.text}
                  </span>
                </div>
              )}


              {advance && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <Wallet className="w-3.5 h-3.5" />
                      Admission advance
                    </span>
                    {ADVANCE_BADGE[advance.status] && (
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${ADVANCE_BADGE[advance.status].cls}`}
                      >
                        {ADVANCE_BADGE[advance.status].text}
                      </span>
                    )}
                  </div>


                  {advance.status === 'DUE' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Advance amount</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatRupees(advance.amount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Paid</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatRupees(advance.paid)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Still due</span>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {formatRupees(fromCents(advanceStillCents))}
                        </span>
                      </div>
                    </div>
                  )}


                  {advance.status === 'PAID' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Advance received</span>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {formatRupees(advance.amount)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Received {formatDateTime(advance.closedAt)}
                        {advance.closedBy ? ` by ${advance.closedBy}` : ''}.
                      </p>
                    </div>
                  )}


                  {advance.status === 'SETTLED' && (
                    <p className="text-xs text-slate-600">
                      The bill was closed before the advance was full. The rest was collected on the bill.
                    </p>
                  )}
                </div>
              )}


              {mode === 'record' && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 text-xs">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Record payment
                    </span>
                    <p className="text-xs text-slate-600 mt-1">
                      {isAdmissionBill
                        ? 'Pay any time. The bill closes after discharge, once fully paid.'
                        : 'Record what the relative pays now. The visit closes once fully paid.'}
                    </p>
                  </div>


                  <div className="flex items-center justify-between">
                    <button
                      onClick={payFullBalance}
                      className="text-xs font-bold text-teal-800 hover:underline cursor-pointer"
                    >
                      Pay full balance
                    </button>
                    <button
                      onClick={addLine}
                      className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add payment line
                    </button>
                  </div>


                  {renderLines(lines, updateLine, removePaymentLine, 'record')}


                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Entered {formatRupees(fromCents(enteredCents))} of{' '}
                    {formatRupees(fromCents(stillDueCents))} still due
                  </p>


                  {enteredCents > 0 && advanceOpen && (
                    <p className="text-[11px] text-slate-600 tabular-nums">
                      {formatRupees(fromCents(advanceShareCents))} to advance,{' '}
                      {formatRupees(fromCents(billShareCents))} to bill.
                    </p>
                  )}


                  {recordProblem && <p className="text-[11px] text-amber-700">{recordProblem}</p>}


                  {actionError && (
                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{actionError}</span>
                    </div>
                  )}


                  <button
                    onClick={openRecordConfirm}
                    disabled={recordBlocked}
                    className="w-full px-4 py-2.5 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {busy ? 'Recording...' : recordButtonLabel}
                  </button>
                </div>
              )}


              {mode === 'close' && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3 text-xs">
                  <p className="text-xs text-slate-600">
                    {refundCents > 0
                      ? `The deposit covers this bill. ${formatRupees(bill.refundDue)} will be refunded as ${refundName}. Recorded as Deposit refund.`
                      : 'Nothing to collect. Close the bill to finish it.'}
                  </p>


                  {actionError && (
                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{actionError}</span>
                    </div>
                  )}


                  <button
                    onClick={openCloseConfirm}
                    disabled={busy}
                    className="w-full px-4 py-2.5 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {busy ? 'Closing...' : 'Close bill'}
                  </button>
                </div>
              )}


              {mode === 'wait' && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-600">
                  {isActiveAdmission
                    ? 'Still admitted. The bill stays open until discharge and fully paid.'
                    : 'Nothing to collect yet.'}
                </div>
              )}


              {mode === 'locked' && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-600">
                  Payments open when the consultation is complete.
                </div>
              )}


              {mode === 'settled' && (
                <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200 text-teal-900 text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    Settled
                  </div>
                  <p>
                    Closed {formatDateTime(bill.settledAt)} by {bill.settledBy || 'billing'}. This bill
                    leaves the billing list.
                  </p>
                </div>
              )}


              {paymentRecords.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Payment record
                  </span>
                  <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
                    {paymentRecords.map((p, idx) => {
                      const isRefund = REFUND_RECORD_TYPES.includes(p.transactionType);
                      const amount = Math.abs(Number(p.amount || 0));
                      const label = RECORD_LABELS[p.transactionType] || 'Payment';
                      return (
                        <div
                          key={p.id ?? idx}
                          className="p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="block font-bold text-slate-900">{label}</span>
                            <span className="block text-[11px] text-slate-500">
                              {paymentRecordText(p)}
                            </span>
                            {p.reference && (
                              <span className="block text-[11px] text-slate-500 break-all">
                                Ref: {p.reference}
                              </span>
                            )}
                            <span className="block text-[11px] text-slate-500">
                              Recorded by {p.recordedBy || '—'}
                            </span>
                            <span className="block text-[11px] text-slate-400">
                              {formatDateTime(p.createdAt)}
                            </span>
                          </div>
                          <span
                            className={`tabular-nums font-bold shrink-0 ${
                              isRefund ? 'text-emerald-800' : 'text-slate-900'
                            }`}
                          >
                            {formatSigned(amount, isRefund)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>


      {confirmOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 font-['Plus_Jakarta_Sans',sans-serif]">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-xl border border-slate-200/80">
            <h3 className="text-base font-bold tracking-tight text-slate-900">
              {confirmKind === 'close' ? 'Close this bill?' : 'Record this payment?'}
            </h3>
            <p className="text-xs text-slate-600 mt-2">
              {confirmKind === 'close' ? closeConfirmText : recordConfirmText}
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Not yet
              </button>
              <button
                onClick={handleConfirm}
                className="px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800 cursor-pointer"
              >
                {confirmKind === 'close' ? 'Yes, close' : 'Yes, record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
