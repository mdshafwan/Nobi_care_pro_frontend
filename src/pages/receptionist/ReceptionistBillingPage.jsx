import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Receipt,
  Search,
  RefreshCw,
  AlertTriangle,
  Loader2,
  BedDouble,
  Stethoscope,
  History,
} from 'lucide-react';
import { billingService, billingErrorMessage } from '../../services/billingService';
import BillingPanel from '../../components/receptionist/BillingPanel';


const TAB_SENTENCE = {
  open: 'Bills stay open until fully paid. Admission bills close after discharge.',
  history: 'Closed bills. Read-only record of payments and refunds.',
};


const TH_ROW =
  'bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold text-slate-400 uppercase tracking-wider';


function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}


function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}


function rowTime(r) {
  return r.rowType === 'OPD_VISIT' ? r.visitAt : r.admittedAt;
}


function rowTargetId(r) {
  if (r.rowType === 'OPD_VISIT') return r.tokenId ?? r.id;
  return r.admissionId ?? r.id;
}


function matchesSearch(r, query) {
  if (!query) return true;
  return [r.patientName, r.mrn, r.ward, r.bedNumber, r.tokenNumber, r.doctorName].some((v) =>
    String(v || '').toLowerCase().includes(query)
  );
}


// Balance text for open rows. Uses stillDue (what the relative still owes after every payment).
function renderOpenBalance(r) {
  const isOpd = r.rowType === 'OPD_VISIT';
  if (Number(r.stillDue || 0) > 0) {
    return `${formatRupees(r.stillDue)} still due`;
  }
  if (Number(r.refundDue || 0) > 0) {
    return r.isActive
      ? `${formatRupees(r.refundDue)} refund at settlement`
      : `${formatRupees(r.refundDue)} refund due`;
  }
  return isOpd ? 'Nothing to collect' : 'Covered by deposit';
}


function balanceTone(r) {
  if (Number(r.stillDue || 0) > 0) return 'text-amber-700';
  if (Number(r.refundDue || 0) > 0) return 'text-emerald-700';
  return 'text-slate-500';
}


function Badge({ tone = 'slate', children }) {
  const tones = {
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    sky: 'bg-sky-50 text-sky-800 border-sky-200',
    teal: 'bg-teal-50 text-teal-800 border-teal-200',
    rose: 'bg-rose-50 text-rose-800 border-rose-200',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${tones[tone]}`}
    >
      {children}
    </span>
  );
}


function StatCard({ label, value, sub, highlight = false }) {
  return (
    <div
      className={`p-5 rounded-3xl border shadow-sm ${
        highlight ? 'bg-amber-50/70 border-amber-200/80' : 'bg-white border-slate-200/80'
      }`}
    >
      <span
        className={`text-[11px] font-bold uppercase tracking-wider block ${
          highlight ? 'text-amber-900' : 'text-slate-400'
        }`}
      >
        {label}
      </span>
      <div
        className={`text-3xl font-bold mt-2 tabular-nums ${
          highlight ? 'text-amber-900' : 'text-slate-900'
        }`}
      >
        {value}
      </div>
      <span className={`text-xs mt-0.5 block ${highlight ? 'text-amber-700' : 'text-slate-500'}`}>
        {sub}
      </span>
    </div>
  );
}


export default function ReceptionistBillingPage() {
  const [tab, setTab] = useState('open');
  const [admissionRows, setAdmissionRows] = useState([]);
  const [opdRows, setOpdRows] = useState([]);
  const [historyRows, setHistoryRows] = useState([]);
  const [billingLoaded, setBillingLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [billingError, setBillingError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [billingOptions, setBillingOptions] = useState(null);
  const [billingSearch, setBillingSearch] = useState('');
  const [openTarget, setOpenTarget] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);


  const loadOpen = useCallback(async () => {
    try {
      const [admissions, opd] = await Promise.all([
        billingService.listAdmissions(),
        billingService.listOpdVisits(),
      ]);
      setAdmissionRows(Array.isArray(admissions) ? admissions : []);
      setOpdRows(Array.isArray(opd) ? opd : []);
      setBillingError('');
    } catch (err) {
      setBillingError(billingErrorMessage(err, 'Could not load open bills.'));
    } finally {
      setBillingLoaded(true);
    }
  }, []);


  const loadHistory = useCallback(async () => {
    try {
      const rows = await billingService.listHistory();
      setHistoryRows(Array.isArray(rows) ? rows : []);
      setHistoryError('');
    } catch (err) {
      setHistoryError(billingErrorMessage(err, 'Could not load closed bills.'));
    } finally {
      setHistoryLoaded(true);
    }
  }, []);


  const loadBillingOptions = useCallback(async () => {
    try {
      const options = await billingService.getOptions();
      setBillingOptions(options);
      setOptionsError('');
    } catch (err) {
      setOptionsError(billingErrorMessage(err, 'Could not load payment options.'));
    }
  }, []);


  const refreshAll = useCallback(() => {
    loadOpen();
    loadHistory();
  }, [loadOpen, loadHistory]);


  useEffect(() => {
    loadBillingOptions();
    refreshAll();
    const id = setInterval(refreshAll, 8000);
    return () => clearInterval(id);
  }, [loadBillingOptions, refreshAll]);


  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([loadOpen(), loadHistory(), loadBillingOptions()]);
    setTimeout(() => setIsRefreshing(false), 400);
  };


  const openRows = useMemo(() => {
    return [...admissionRows, ...opdRows].sort(
      (a, b) => (new Date(rowTime(b)).getTime() || 0) - (new Date(rowTime(a)).getTime() || 0)
    );
  }, [admissionRows, opdRows]);


  const query = billingSearch.trim().toLowerCase();
  const activeRows = tab === 'open' ? openRows : historyRows;
  const filteredRows = activeRows.filter((r) => matchesSearch(r, query));


  // Open bills KPIs
  const openCount = openRows.length;
  const stillAdmittedCount = admissionRows.filter((r) => r.isActive).length;
  const readyToCloseCount = openRows.filter((r) => r.canClose).length;


  // Closed bills KPIs
  const closedCount = historyRows.length;
  const collectedTotal = historyRows.reduce((s, r) => s + Number(r.paidSoFar || 0), 0);
  const refundedTotal = historyRows.reduce((s, r) => s + Number(r.depositRefunded || 0), 0);


  const openPanel = (r) => {
    setOpenTarget({
      rowType: r.rowType,
      id: rowTargetId(r),
      patientName: r.patientName,
    });
  };


  const loading = tab === 'open' ? !billingLoaded : !historyLoaded;
  const tabError = tab === 'open' ? billingError : historyError;


  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-800 antialiased p-6 lg:p-8 space-y-8 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-700 mb-1">
            <Receipt className="w-4 h-4 text-rose-600" />
            <span>Front Desk Reception • Billing & Settlement</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Billing & Settlement
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Payments can be taken in parts at the billing desk. Admitted patients' payments go to the
            advance first, until it is full. Bills close after discharge, once fully paid. No payment
            is taken at the token or at intake.
          </p>
        </div>

        <button
          onClick={handleManualRefresh}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-sm hover:bg-slate-50 transition-all cursor-pointer ${
            isRefreshing ? 'opacity-70' : ''
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Sync Billing</span>
        </button>
      </div>

      {/* Banners */}
      {optionsError && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{optionsError}</span>
        </div>
      )}
      {tabError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{tabError} The list below may be out of date.</span>
        </div>
      )}

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {tab === 'open' ? (
          <>
            <StatCard label="Open Bills" value={openCount} sub="Admissions and OPD visits" />
            <StatCard
              label="Still Admitted"
              value={stillAdmittedCount}
              sub="Bill stays open until discharge and fully paid"
            />
            <StatCard
              label="Ready to Close"
              value={readyToCloseCount}
              sub="Fully paid or nothing due"
              highlight
            />
          </>
        ) : (
          <>
            <StatCard
              label="Closed Bills"
              value={closedCount}
              sub={closedCount === 1 ? '1 bill closed' : `${closedCount} bills closed`}
            />
            <StatCard
              label="Collected"
              value={formatRupees(collectedTotal)}
              sub="Payments received, including advances"
            />
            <StatCard
              label="Refunds Paid"
              value={formatRupees(refundedTotal)}
              sub="Refunded at the desk"
            />
          </>
        )}
      </div>

      {/* List */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { key: 'open', label: `Open bills (${openCount})`, icon: Receipt },
              { key: 'history', label: 'Billed history', icon: History },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[280px]">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={billingSearch}
              onChange={(e) => setBillingSearch(e.target.value)}
              placeholder="Search by patient, MRN, ward, bed, token..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all bg-slate-50/50"
            />
          </div>
        </div>

        <p className="px-5 pt-3 text-xs text-slate-500">
          <span className="font-bold text-slate-700">
            {tab === 'open' ? 'Billing list. ' : 'Closed bills. '}
          </span>
          {TAB_SENTENCE[tab]}
        </p>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Loading...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            {query
              ? 'No bills match your search.'
              : tab === 'open'
                ? 'No open bills right now.'
                : 'No closed bills yet.'}
          </div>
        ) : tab === 'open' ? (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className={TH_ROW}>
                  <th className="py-3.5 px-5">Patient & MRN</th>
                  <th className="py-3.5 px-5">Ward & Bed / Token</th>
                  <th className="py-3.5 px-5">Status</th>
                  <th className="py-3.5 px-5 text-right">Bill Total</th>
                  <th className="py-3.5 px-5 text-right">Paid So Far</th>
                  <th className="py-3.5 px-5 text-right">Deposit Held</th>
                  <th className="py-3.5 px-5">Balance</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((r) => {
                  const isOpd = r.rowType === 'OPD_VISIT';
                  return (
                    <tr
                      key={`${r.rowType}-${rowTargetId(r)}`}
                      className="hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0">
                            {String(r.patientName || '?').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block capitalize">
                              {r.patientName}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">{r.mrn}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-5">
                        {isOpd ? (
                          <>
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <Stethoscope className="w-3.5 h-3.5 text-slate-500" />
                              Token {r.tokenNumber} • OPD
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {r.doctorName} • Consulted {formatDateTime(r.visitAt)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <BedDouble className="w-3.5 h-3.5 text-slate-500" />
                              {r.ward} • Bed {r.bedNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Admitted {formatDateTime(r.admittedAt)}
                            </p>
                          </>
                        )}
                      </td>

                      <td className="py-4 px-5">
                        <div className="flex flex-col items-start gap-1.5">
                          {isOpd ? (
                            r.canClose ? (
                              <Badge tone="emerald">OPD visit • ready to close</Badge>
                            ) : (
                              <Badge tone="sky">OPD visit • balance due</Badge>
                            )
                          ) : r.isActive ? (
                            <Badge tone="amber">Still admitted</Badge>
                          ) : r.canClose ? (
                            <Badge tone="emerald">Discharged • ready to close</Badge>
                          ) : (
                            <Badge tone="amber">Discharged • balance due</Badge>
                          )}
                          {!isOpd &&
                            r.advanceStatus === 'DUE' &&
                            Number(r.advanceStillDue || 0) > 0 && (
                              <Badge tone="rose">
                                Advance {formatRupees(r.advanceStillDue)} still due
                              </Badge>
                            )}
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right font-bold text-slate-900 tabular-nums">
                        {formatRupees(r.billTotal)}
                      </td>

                      <td className="py-4 px-5 text-right text-slate-700 tabular-nums">
                        {formatRupees(r.paidSoFar)}
                      </td>

                      <td className="py-4 px-5 text-right text-slate-700 tabular-nums">
                        {isOpd ? '—' : formatRupees(r.depositPaid)}
                      </td>

                      <td className={`py-4 px-5 font-bold ${balanceTone(r)}`}>
                        {renderOpenBalance(r)}
                      </td>

                      <td className="py-4 px-5 text-right">
                        <button
                          onClick={() => openPanel(r)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 transition-colors shadow-sm cursor-pointer"
                        >
                          Open bill
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className={TH_ROW}>
                  <th className="py-3.5 px-5">Patient & MRN</th>
                  <th className="py-3.5 px-5">Ward & Bed / Token</th>
                  <th className="py-3.5 px-5">Closed</th>
                  <th className="py-3.5 px-5 text-right">Bill Total</th>
                  <th className="py-3.5 px-5 text-right">Deposit</th>
                  <th className="py-3.5 px-5">Paid / Refund</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((r) => {
                  const isOpd = r.rowType === 'OPD_VISIT';
                  return (
                    <tr
                      key={`${r.rowType}-${rowTargetId(r)}-${r.settledAt}`}
                      className="hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0">
                            {String(r.patientName || '?').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block capitalize">
                              {r.patientName}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">{r.mrn}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-5">
                        {isOpd ? (
                          <>
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <Stethoscope className="w-3.5 h-3.5 text-slate-500" />
                              Token {r.tokenNumber} • OPD
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {r.doctorName} • Visit {formatDateTime(r.visitAt)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <BedDouble className="w-3.5 h-3.5 text-slate-500" />
                              {r.ward} • Bed {r.bedNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Discharged {formatDateTime(r.dischargedAt)}
                            </p>
                          </>
                        )}
                      </td>

                      <td className="py-4 px-5">
                        <p className="text-slate-900">{formatDateTime(r.settledAt)}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">by {r.settledBy || '—'}</p>
                      </td>

                      <td className="py-4 px-5 text-right font-bold text-slate-900 tabular-nums">
                        {formatRupees(r.billTotal)}
                      </td>

                      <td className="py-4 px-5 text-right text-slate-700 tabular-nums">
                        {isOpd || !Number(r.depositPaid) ? '—' : formatRupees(r.depositPaid)}
                      </td>

                      <td className="py-4 px-5">
                        <div className="flex flex-col gap-1">
                          {Number(r.paidSoFar) > 0 && (
                            <span className="font-semibold text-slate-900">
                              Paid {formatRupees(r.paidSoFar)}
                            </span>
                          )}
                          {Number(r.depositRefunded) > 0 && (
                            <span className="font-semibold text-emerald-700">
                              Refund {formatRupees(r.depositRefunded)}
                            </span>
                          )}
                          {!Number(r.paidSoFar) && !Number(r.depositRefunded) && (
                            <span className="text-slate-500">Covered by deposit</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right">
                        <button
                          onClick={() => openPanel(r)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition-colors shadow-sm cursor-pointer"
                        >
                          View record
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openTarget && (
        <BillingPanel
          target={openTarget}
          options={billingOptions}
          onClose={() => setOpenTarget(null)}
          onChanged={refreshAll}
        />
      )}
    </div>
  );
}