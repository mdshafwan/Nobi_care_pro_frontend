import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Stethoscope,
  Search,
  CheckCircle2,
  AlertTriangle,
  Send,
  FileText,
  HeartPulse,
  Pill,
  Syringe,
  FlaskConical,
  History,
  Copy,
  Calendar,
  UserCheck,
  RefreshCw,
  Building2,
  Bed,
  Plus,
  Trash2,
  X,
  Loader2,
  Lock,
} from 'lucide-react';
import apiClient, {
  clinicalService,
  queueService,
  opsService,
  mastersService,
} from '../../services/api';
import AdmitToWardPanel from '../../components/doctor/AdmitToWardPanel';
import VitalsPanel from '../../components/doctor/VitalsPanel';

const SOAP_FIELDS = [
  { key: 'subjective', label: 'Subjective (S)', hint: "Symptoms and history in patient's words", placeholder: 'e.g. 3-day history of elevated morning blood pressure, mild headache...' },
  { key: 'objective', label: 'Objective (O)', hint: 'Physical exam and vitals review', placeholder: 'e.g. BP 138/88 mmHg, HR 74 bpm regular, lungs clear to auscultation...' },
  { key: 'assessment', label: 'Assessment (A)', hint: 'Clinical impression and differential', placeholder: 'e.g. Essential hypertension, partly controlled on current therapy...' },
  { key: 'plan', label: 'Plan (P)', hint: 'Treatment, regimen and follow-up', placeholder: 'e.g. Continue medicines, low-salt diet, review in 4 weeks...' },
];

const ORDER_TABS = [
  { key: 'ALL', label: 'All Orders' },
  { key: 'MEDICINE', label: 'Medicines', icon: Pill },
  { key: 'INJECTION', label: 'Injections', icon: Syringe },
  { key: 'TEST', label: 'Tests & Labs', icon: FlaskConical },
];

const TYPE_LABEL = {
  MEDICINE: 'Medicine',
  INJECTION: 'Injection',
  TEST: 'Test',
};

const SEARCH_PLACEHOLDER = {
  MEDICINE: 'Search medicines from price list...',
  INJECTION: 'Search injections from price list...',
};

// Order types that can be saved as part of a signed consultation
const CONSULTATION_ORDER_TYPES = ['MEDICINE', 'INJECTION'];

const FREQUENCIES = [
  'Once Daily (OD)',
  'Twice Daily (BD)',
  'Thrice Daily (TDS)',
  'Every 8 Hours',
  'As Needed (PRN)',
  'Single Dose (STAT)',
];

const ROUTES = ['IV', 'IM', 'SC'];

const SEARCH_DEBOUNCE_MS = 300;

const EMPTY_HISTORY = { mrn: null, loading: false, count: 0, latest: null, error: false };
const EMPTY_ADMISSION = { mrn: null, loading: false, isAdmitted: false, admissionId: '', bed: '', error: '' };
const EMPTY_ADMISSION_HISTORY = { mrn: null, loading: false, items: [], error: '' };
const EMPTY_ORDERS = { tokenId: null, rows: [], loading: false, error: '' };

const rupees = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const getErrorMessage = (err) => {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => `${(d.loc || []).slice(1).join('.') || 'field'}: ${d.msg}`).join('; ');
  }
  if (typeof detail === 'string') return detail;
  if (err?.code === 'ECONNABORTED') return 'The request timed out. Check that backend is running.';
  if (!err?.response) return 'Cannot reach the backend. Check that uvicorn is running.';
  return err?.message || 'Unknown error.';
};

const parseDurationDays = (text) => {
  const match = String(text || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 7;
};

const formatStatus = (status) => {
  const text = String(status || '').replace(/_/g, ' ').trim().toLowerCase();
  if (!text) return 'Unknown';
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/\ber\b/, 'ER');
};

const statusBadgeClass = (status) => {
  const s = String(status || '').toUpperCase();
  if (s === 'IN_CONSULTATION') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (s === 'COMPLETED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'WAITING') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-sky-50 text-sky-800 border-sky-200';
};

const isEmergencyToken = (p) => {
  const status = String(p?.status || '').toUpperCase();
  const priority = String(p?.priority || '').toUpperCase();
  return status === 'DISPATCHED TO ER' || priority.includes('EMERGENCY');
};

const formatDate = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const normalizePrescription = (px, index = 0) => {
  if (typeof px === 'string') {
    return {
      key: `rx-${index}`,
      name: px,
      dosage: '',
      frequency: '',
      duration: '',
      instructions: '',
      itemType: 'MEDICINE',
      route: '',
    };
  }
  const days = px.duration_days ?? px.durationDays;
  return {
    key: px.id || `rx-${index}`,
    name: px.name || px.medication_name || px.medicationName || px.drugName || 'Unnamed item',
    dosage: px.dosage || '',
    frequency: px.frequency || '',
    duration: px.duration || (days ? `${days} Days` : ''),
    instructions: px.instructions || '',
    itemType: String(px.item_type || px.itemType || 'MEDICINE').toUpperCase(),
    route: px.route || '',
  };
};

const normalizeEncounter = (entry) => ({
  id: entry.id,
  doctorName: entry.doctorName || entry.lastDoctorName || 'Unknown clinician',
  specialty: entry.specialty || '',
  visitDate: entry.visitDate || '',
  visitSource: String(entry.visitSource || 'HOSPITAL').toUpperCase(),
  facility: entry.facility || '',
  primaryDiagnosis: entry.primaryDiagnosis || 'Not recorded',
  clinicalRemarks: entry.clinicalRemarks || '',
  prescriptions: (entry.prescriptions || []).map(normalizePrescription),
});

const normalizeAdmissionOrder = (o, index = 0) => ({
  id: o.id || o.orderId || `order-${index}`,
  orderType: String(o.orderType || o.order_type || '').toUpperCase(),
  itemName: o.itemName || o.item_name || 'Unnamed item',
  dose: o.dose || '',
  route: o.route || '',
  frequency: o.frequency || '',
  total: Number(o.total ?? 0),
  status: String(o.status || 'ACTIVE').toUpperCase(),
});

const normalizeAdmission = (a, index = 0) => ({
  id: a.id || a.admissionId || `adm-${index}`,
  bed: a.bedNumber || a.bed || '',
  ward: a.ward || a.wardName || '',
  diagnosis: a.diagnosis || a.primaryDiagnosis || 'Not recorded',
  admittedAt: a.admittedAt || '',
  dischargedAt: a.dischargedAt || '',
  isActive: a.isActive === true,
  orders: (Array.isArray(a.orders) ? a.orders : []).map(normalizeAdmissionOrder),
});

// One OPD order row as saved on the token (doctor view)
const normalizeOpdOrder = (o, index = 0) => ({
  id: o.id || `opd-order-${index}`,
  type: String(o.orderType || o.order_type || '').toUpperCase(),
  itemName: o.itemName || o.item_name || 'Unnamed item',
  dose: o.dose || '',
  route: o.route || '',
  frequency: o.frequency || '',
  durationDays: o.durationDays ?? o.duration_days ?? null,
  quantity: Number(o.quantity ?? 1),
  instructions: o.instructions || '',
  total: Number(o.totalAmount ?? o.total_amount ?? 0),
  removedFromBill: o.billingRemoved === true,
});

function lineDetail(l) {
  const parts = [];
  if (l.route) parts.push(`Route ${l.route}`);
  if (l.dose) parts.push(l.dose);
  if (l.frequency) parts.push(l.frequency);
  if (l.durationDays) parts.push(`${l.durationDays} day(s)`);
  parts.push(`Qty ${l.quantity}`);
  if (l.instructions) parts.push(l.instructions);
  return parts.join(' · ');
}

function toOrderPayload(l) {
  return {
    order_type: l.type,
    item_name: l.itemName,
    dose: l.dose || null,
    route: l.type === 'INJECTION' ? l.route : null,
    frequency: l.frequency || null,
    duration_days: l.durationDays ?? null,
    quantity: Number(l.quantity) || 1,
    instructions: l.instructions || null,
  };
}

function toPrescriptionPayload(l) {
  const isInjection = l.type === 'INJECTION';
  return {
    name: l.itemName,
    medication_name: l.itemName,
    dosage: l.dose || (isInjection ? 'As directed' : ''),
    frequency: l.frequency || (isInjection ? 'Single Dose (STAT)' : 'Once Daily (OD)'),
    instructions: l.instructions || (isInjection ? 'As directed' : 'As prescribed'),
    duration_days: l.durationDays || (isInjection ? 1 : 7),
    item_type: l.type,
    route: isInjection ? l.route : null,
    quantity: l.quantity || 1,
  };
}

// Master search hook
function useMasterSearch(fetchFn, query, enabled) {
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (!enabled || q === '') {
      setResults([]);
      setSearching(false);
      setError('');
      return undefined;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const list = await fetchFn(q);
        if (alive) {
          setResults(Array.isArray(list) ? list : []);
          setError('');
        }
      } catch (err) {
        if (alive) {
          setResults([]);
          setError(getErrorMessage(err));
        }
      } finally {
        if (alive) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [fetchFn, query, enabled]);

  return { results, searching, error };
}

// Pick-only diagnosis search
function DiseasePicker({ value, excludeId, onPick, onClear, disabled, placeholder }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { results, searching, error } = useMasterSearch(mastersService.getDiseases, query, !value);

  if (value) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-slate-800">
          <span className="font-bold text-emerald-950">{value.label}</span>
          {value.code && (
            <span className="text-[11px] font-bold text-emerald-700 bg-white/80 px-2 py-0.5 rounded-md border border-emerald-200/60 tabular-nums">
              ICD-10 {value.code}
            </span>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onClear();
              setQuery('');
            }}
            className="ml-auto text-xs font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-50"
          >
            Change
          </button>
        </div>
        {Array.isArray(value.precautions) && value.precautions.length > 0 && (
          <div className="text-[11px] text-amber-800 bg-amber-50/60 p-2 rounded-lg border border-amber-200/60">
            <span className="font-semibold">Precautions (doctor only):</span> {value.precautions.join(' · ')}
          </div>
        )}
      </div>
    );
  }

  const visible = results.filter((d) => d.id !== excludeId);
  const showDrop = open && query.trim() !== '';

  return (
    <div className="relative">
      <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white"
      />
      {showDrop && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl z-30 max-h-56 overflow-y-auto p-1.5 space-y-1">
          {searching && <div className="p-2.5 text-xs text-slate-400">Searching disease master...</div>}
          {!searching && error && <div className="p-2.5 text-xs text-rose-700">{error}</div>}
          {!searching && !error && visible.length === 0 && (
            <div className="p-2.5 text-xs text-slate-400">No match in the disease list.</div>
          )}
          {!searching &&
            !error &&
            visible.map((d) => {
              const hasCode = !!d.icd10Code;
              return (
                <button
                  type="button"
                  key={d.id}
                  disabled={!hasCode}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (!hasCode) return;
                    onPick({
                      id: d.id,
                      label: d.displayName || d.originalName,
                      code: d.icd10Code,
                      precautions: Array.isArray(d.precautions) ? d.precautions : [],
                    });
                    setQuery('');
                    setOpen(false);
                  }}
                  className={`w-full text-left p-2 rounded-lg text-xs flex items-center justify-between gap-3 transition-colors ${
                    hasCode ? 'hover:bg-rose-50 text-slate-800' : 'text-slate-300 cursor-not-allowed bg-slate-50/50'
                  }`}
                >
                  <span className="font-semibold">{d.displayName || d.originalName}</span>
                  <span className="text-[10px] font-bold uppercase tabular-nums">
                    {hasCode ? `ICD-10 ${d.icd10Code}` : 'No ICD-10 code'}
                  </span>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}

// Symptom multi-select picker
function SymptomPicker({ picks, onAdd, onRemove, disabled }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { results, searching, error } = useMasterSearch(mastersService.getSymptoms, query, true);

  const pickedNames = new Set(picks.map((p) => p.originalName));
  const visible = results.filter((r) => !pickedNames.has(r.originalName));
  const showDrop = open && query.trim() !== '';

  return (
    <div className="space-y-2">
      {picks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picks.map((p) => (
            <span
              key={p.originalName}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200/80"
            >
              <span>{p.label}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(p.originalName)}
                className="hover:text-rose-600 rounded-full text-indigo-400 font-bold"
                aria-label={`Remove ${p.label}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          placeholder="Type a symptom to search..."
          disabled={disabled}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white"
        />
        {showDrop && (
          <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl z-30 max-h-56 overflow-y-auto p-1.5 space-y-1">
            {searching && <div className="p-2.5 text-xs text-slate-400">Searching symptom master...</div>}
            {!searching && error && <div className="p-2.5 text-xs text-rose-700">{error}</div>}
            {!searching && !error && visible.length === 0 && (
              <div className="p-2.5 text-xs text-slate-400">No match in symptom master.</div>
            )}
            {!searching &&
              !error &&
              visible.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onAdd({
                      originalName: r.originalName,
                      label: r.displayName || r.originalName,
                    });
                    setQuery('');
                    setOpen(false);
                  }}
                  className="w-full text-left p-2 rounded-lg text-xs hover:bg-indigo-50 text-slate-800 font-medium transition-colors"
                >
                  {r.displayName || r.originalName}
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Price search dropdown
function PriceSearch({ items, picked, onPick, disabled, placeholder }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? items.filter((i) => i.itemName.toLowerCase().includes(q)) : items;
    return list.slice(0, 30);
  }, [items, query]);

  if (picked) {
    return (
      <div className="flex items-center gap-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-slate-800">
        <span className="font-bold text-emerald-950 truncate">{picked.itemName}</span>
        <span className="text-[11px] text-slate-500 tabular-nums">· {rupees(picked.unitPrice)}</span>
        <button
          type="button"
          onClick={() => {
            onPick(null);
            setQuery('');
          }}
          className="ml-auto text-xs font-semibold text-rose-600 hover:text-rose-800 shrink-0"
        >
          Change
        </button>
      </div>
    );
  }

  const noItems = items.length === 0;

  return (
    <div className="relative w-full">
      <input
        type="text"
        value={query}
        placeholder={noItems ? 'No items in price list' : placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        disabled={disabled || noItems}
        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white"
      />
      {open && query.trim() !== '' && results.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl border border-slate-200 shadow-xl z-20 p-2 text-xs text-slate-400">
          No match in price list.
        </div>
      )}
      {open && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl border border-slate-200 shadow-xl z-20 max-h-56 overflow-y-auto p-1.5 space-y-1">
          {results.map((i) => (
            <button
              type="button"
              key={i.id}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(i);
                setQuery('');
                setOpen(false);
              }}
              className="w-full text-left p-2 rounded-lg text-xs flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors"
            >
              <span className="font-medium text-slate-800 truncate">{i.itemName}</span>
              <span className="text-slate-400 tabular-nums shrink-0">{rupees(i.unitPrice)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Add Order Row (Medicine or Injection). Saves through onAdd and clears only on success.
function AddOrderBar({ type, items, onAdd, disabled }) {
  const [picked, setPicked] = useState(null);
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('5');
  const [quantity, setQuantity] = useState('1');
  const [route, setRoute] = useState(type === 'INJECTION' ? 'IV' : '');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const showDuration = type === 'MEDICINE';
  const showRoute = type === 'INJECTION';
  const showInstructions = type === 'MEDICINE';

  const clearForm = () => {
    setPicked(null);
    setDose('');
    setFrequency('');
    setDuration('5');
    setQuantity('1');
    setRoute(type === 'INJECTION' ? 'IV' : '');
    setInstructions('');
  };

  async function submit() {
    if (saving) return;
    setError('');
    if (!picked) {
      setError('Search and pick an item from the price list first.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
      setError('Quantity must be a whole number from 1 to 999.');
      return;
    }
    let days = null;
    if (showDuration) {
      days = Number(duration);
      if (duration === '' || !Number.isInteger(days) || days < 1 || days > 365) {
        setError('Days is required for a medicine: 1 to 365.');
        return;
      }
    }
    if (showRoute && !route) {
      setError('Choose a route for this injection: IV, IM or SC.');
      return;
    }
    setSaving(true);
    try {
      await onAdd({
        type,
        itemName: picked.itemName,
        dose: dose.trim(),
        route: showRoute ? route : '',
        frequency,
        durationDays: days,
        quantity: qty,
        instructions: showInstructions ? instructions.trim() : '',
      });
      clearForm();
    } catch (err) {
      setError(err?.message || 'Could not add this order.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/90 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-4">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            {type === 'INJECTION' ? 'Injection Item' : 'Medicine'}
          </label>
          <PriceSearch
            items={items}
            picked={picked}
            onPick={setPicked}
            disabled={disabled || saving}
            placeholder={SEARCH_PLACEHOLDER[type]}
          />
        </div>
        {showRoute && (
          <div className="sm:col-span-2">
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Route
            </label>
            <select
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              disabled={disabled || saving}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            >
              <option value="">Select</option>
              {ROUTES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            Dose / Strength
          </label>
          <input
            type="text"
            value={dose}
            placeholder="e.g. 1 tab / 500mg"
            onChange={(e) => setDose(e.target.value)}
            disabled={disabled || saving}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            Frequency
          </label>
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
            disabled={disabled || saving}
            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          >
            <option value="">Select</option>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
        {showDuration && (
          <div className="sm:col-span-1">
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Days
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              disabled={disabled || saving}
              className="w-full px-2 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 text-center"
            />
          </div>
        )}
        <div className="sm:col-span-1">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            Qty
          </label>
          <input
            type="number"
            min={1}
            max={999}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            disabled={disabled || saving}
            className="w-full px-2 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 text-center"
          />
        </div>
        {showInstructions && (
          <div className="sm:col-span-2">
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Instructions
            </label>
            <input
              type="text"
              value={instructions}
              placeholder="e.g. After meals"
              onChange={(e) => setInstructions(e.target.value)}
              disabled={disabled || saving}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
        )}
        <div className="sm:col-span-1 flex justify-end">
          <button
            type="button"
            onClick={submit}
            disabled={disabled || saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 shadow-sm"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{saving ? 'Adding...' : 'Add'}</span>
          </button>
        </div>
      </div>
      {error && <div className="text-xs text-rose-700 font-semibold">{error}</div>}
    </div>
  );
}

export default function DoctorConsultationPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [identityError, setIdentityError] = useState('');

  const [opdQueue, setOpdQueue] = useState([]);
  const [queueError, setQueueError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  // Patient scoped state
  const [patientHistory, setPatientHistory] = useState(EMPTY_HISTORY);
  const [admission, setAdmission] = useState(EMPTY_ADMISSION);
  const [admissionHistory, setAdmissionHistory] = useState(EMPTY_ADMISSION_HISTORY);
  const [historyVersion, setHistoryVersion] = useState(0);

  // OPD orders saved on the selected token. These feed the OPD visit bill.
  const [ordersState, setOrdersState] = useState(EMPTY_ORDERS);
  const [ordersVersion, setOrdersVersion] = useState(0);
  const [ordersBusy, setOrdersBusy] = useState('');
  const [ordersActionError, setOrdersActionError] = useState('');

  // Price list cache
  const [prices, setPrices] = useState([]);
  const [loadingPrices, setLoadingPrices] = useState(true);
  const [pricesError, setPricesError] = useState('');

  // UI state
  const [showAdmitPanel, setShowAdmitPanel] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);
  const [successMessage, setSuccessMessage] = useState('');

  // Consultation form fields
  const [soap, setSoap] = useState({
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
  });
  const [clinicalRemarks, setClinicalRemarks] = useState('');
  const [primaryPick, setPrimaryPick] = useState(null);
  const [secondaryPick, setSecondaryPick] = useState(null);
  const [symptomPicks, setSymptomPicks] = useState([]);
  const [orderTab, setOrderTab] = useState('ALL');
  const [isFirstVisit, setIsFirstVisit] = useState(false);

  // Outside hospital form
  const [externalOpen, setExternalOpen] = useState(false);
  const [external, setExternal] = useState({
    hospital: '',
    visitDate: '',
    doctorName: '',
    diagnosis: '',
    notes: '',
  });
  const [externalSaving, setExternalSaving] = useState(false);
  const [externalError, setExternalError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Stable queue sort (Emergency tokens first)
  const sortedQueue = useMemo(
    () => [...opdQueue].sort((a, b) => Number(isEmergencyToken(b)) - Number(isEmergencyToken(a))),
    [opdQueue]
  );

  const selectedPatient = useMemo(
    () => opdQueue.find((p) => p.id === selectedId) || null,
    [opdQueue, selectedId]
  );

  const selectedMrn = String(selectedPatient?.mrn || selectedPatient?.patient_mrn || '');
  const selectedName = selectedPatient?.patientName || selectedPatient?.patient_name || 'Patient';
  const isCompleted = String(selectedPatient?.status || '').toUpperCase() === 'COMPLETED';
  const selectedIsEmergency = isEmergencyToken(selectedPatient);

  // Doctor identity comes from the login session (/api/auth/me). No invented fallbacks.
  const displayName = currentUser?.fullName || '';
  const clinicianId = currentUser?.staffOrMrnId || currentUser?.staffId || '';

  // Orders for the selected token only (ignored if they belong to another token)
  const ordersView = ordersState.tokenId === selectedId ? ordersState : EMPTY_ORDERS;
  const opdOrders = ordersView.rows;
  const ordersLoading = ordersView.loading;
  const ordersError = ordersActionError || ordersView.error;

  const testNames = useMemo(
    () => new Set(opdOrders.filter((o) => o.type === 'TEST').map((o) => o.itemName)),
    [opdOrders]
  );

  const ordersLocked = isCompleted || isSubmitting || Boolean(ordersBusy);

  const flashSuccess = (message) => {
    setSuccessMessage(message);
    setTimeout(() => setSuccessMessage(''), 4000);
  };

  const resetConsultationForm = useCallback(() => {
    setSoap({ subjective: '', objective: '', assessment: '', plan: '' });
    setClinicalRemarks('');
    setPrimaryPick(null);
    setSecondaryPick(null);
    setSymptomPicks([]);
    setOrderTab('ALL');
    setIsFirstVisit(false);
    setSaveError('');
    setOrdersActionError('');
    setExternalOpen(false);
    setExternal({ hospital: '', visitDate: '', doctorName: '', diagnosis: '', notes: '' });
    setExternalError('');
    setShowAdmitPanel(false);
  }, []);

  // Read doctor identity from the login session
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiClient.get('/api/auth/me');
        if (alive) setCurrentUser(res.data);
      } catch (err) {
        if (alive) setIdentityError(getErrorMessage(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Load price list once. Inactive items are kept out of the add pickers.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await opsService.getPriceList();
        if (alive) setPrices(Array.isArray(list) ? list : []);
      } catch (err) {
        if (alive) setPricesError(getErrorMessage(err));
      } finally {
        if (alive) setLoadingPrices(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const activePrices = useMemo(() => prices.filter((p) => p.isActive !== false), [prices]);

  const activeNameSet = useMemo(() => new Set(activePrices.map((p) => p.itemName)), [activePrices]);

  // Price categorization (active items only)
  const itemsByType = useMemo(() => {
    const m = { MEDICINE: [], INJECTION: [], TEST: [] };
    activePrices.forEach((p) => {
      if (m[p.itemType]) m[p.itemType].push(p);
    });
    return m;
  }, [activePrices]);

  // A saved row is "off" when its item is no longer active in the price list.
  // Only shown once the price list has loaded, so rows do not flash during load.
  const isOffPriceList = (row) => !loadingPrices && !pricesError && !activeNameSet.has(row.itemName);

  // Test grid: active tests, plus any ticked test that has since been switched off
  const testGridRows = useMemo(() => {
    const active = itemsByType.TEST.map((t) => ({
      key: `t-${t.id}`,
      itemName: t.itemName,
      unitPrice: t.unitPrice,
      offList: false,
    }));
    const activeTestNames = new Set(active.map((t) => t.itemName));
    const offTicked = opdOrders
      .filter((o) => o.type === 'TEST' && !activeTestNames.has(o.itemName))
      .map((o) => ({
        key: `o-${o.id}`,
        itemName: o.itemName,
        unitPrice: o.total,
        offList: true,
      }));
    return [...active, ...offTicked];
  }, [itemsByType, opdOrders]);

  const tabRows = orderTab === 'ALL' ? opdOrders : opdOrders.filter((r) => r.type === orderTab);
  const tabTotal = tabRows.reduce((sum, r) => sum + (r.removedFromBill ? 0 : r.total), 0);

  function countFor(type) {
    return type === 'ALL' ? opdOrders.length : opdOrders.filter((r) => r.type === type).length;
  }

  // Load queue. No localStorage fallback: on failure the list keeps its last loaded state and says so.
  const loadQueue = useCallback(async () => {
    try {
      const liveQueue = await queueService.getActiveQueue();
      if (Array.isArray(liveQueue)) {
        setOpdQueue(liveQueue);
        setQueueError('');
        setBackendOnline(true);
      }
    } catch (apiErr) {
      setBackendOnline(false);
      setQueueError(getErrorMessage(apiErr));
    }
  }, []);

  useEffect(() => {
    loadQueue();
    const interval = setInterval(loadQueue, 3500);
    return () => clearInterval(interval);
  }, [loadQueue]);

  // Keep selection valid
  useEffect(() => {
    const stillInQueue = opdQueue.some((p) => p.id === selectedId);
    if (stillInQueue) return;
    const next =
      sortedQueue.find((p) => isEmergencyToken(p)) ||
      sortedQueue.find((p) => p.status === 'IN_CONSULTATION') ||
      sortedQueue.find((p) => p.status === 'WAITING') ||
      sortedQueue[0] ||
      null;
    setSelectedId(next ? next.id : null);
  }, [opdQueue, sortedQueue, selectedId]);

  useEffect(() => {
    resetConsultationForm();
  }, [selectedId, resetConsultationForm]);

  // Load patient encounters
  useEffect(() => {
    if (!selectedMrn) {
      setPatientHistory(EMPTY_HISTORY);
      return undefined;
    }
    let active = true;
    setPatientHistory({ ...EMPTY_HISTORY, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await clinicalService.getPatientEncounters(selectedMrn);
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setPatientHistory({
          mrn: selectedMrn,
          loading: false,
          count: list.length,
          latest: list.length > 0 ? normalizeEncounter(list[0]) : null,
          error: false,
        });
      } catch (err) {
        if (!active) return;
        setPatientHistory({ ...EMPTY_HISTORY, mrn: selectedMrn, error: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Current admission status
  useEffect(() => {
    if (!selectedMrn) {
      setAdmission(EMPTY_ADMISSION);
      return undefined;
    }
    let active = true;
    setAdmission({ ...EMPTY_ADMISSION, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await opsService.getPatientAdmission(selectedMrn);
        if (!active) return;
        const admitted = data?.isAdmitted === true;
        setAdmission({
          mrn: selectedMrn,
          loading: false,
          isAdmitted: admitted,
          admissionId: admitted ? String(data?.admissionId || '') : '',
          bed: admitted ? String(data?.bed || '') : '',
          error: '',
        });
      } catch (err) {
        if (!active) return;
        setAdmission({
          ...EMPTY_ADMISSION,
          mrn: selectedMrn,
          error: `Could not check admission status. ${getErrorMessage(err)}`,
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Past admission history
  useEffect(() => {
    if (!selectedMrn) {
      setAdmissionHistory(EMPTY_ADMISSION_HISTORY);
      return undefined;
    }
    let active = true;
    setAdmissionHistory({ ...EMPTY_ADMISSION_HISTORY, mrn: selectedMrn, loading: true });
    (async () => {
      try {
        const data = await opsService.getAdmissionHistory(selectedMrn);
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setAdmissionHistory({
          mrn: selectedMrn,
          loading: false,
          items: list.map(normalizeAdmission),
          error: '',
        });
      } catch (err) {
        if (!active) return;
        setAdmissionHistory({
          ...EMPTY_ADMISSION_HISTORY,
          mrn: selectedMrn,
          error: getErrorMessage(err),
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMrn, historyVersion]);

  // Saved OPD orders for the selected token
  useEffect(() => {
    if (!selectedId) {
      setOrdersState(EMPTY_ORDERS);
      return undefined;
    }
    let alive = true;
    setOrdersState((prev) => ({
      tokenId: selectedId,
      rows: prev.tokenId === selectedId ? prev.rows : [],
      loading: true,
      error: '',
    }));
    (async () => {
      try {
        const data = await opsService.getOpdTokenOrders(selectedId);
        if (!alive) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setOrdersState({
          tokenId: selectedId,
          rows: list.map(normalizeOpdOrder),
          loading: false,
          error: '',
        });
      } catch (err) {
        if (!alive) return;
        setOrdersState((prev) => ({
          tokenId: selectedId,
          rows: prev.tokenId === selectedId ? prev.rows : [],
          loading: false,
          error: `Could not load saved orders. ${getErrorMessage(err)}`,
        }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [selectedId, ordersVersion]);

  const historyView = patientHistory.mrn === selectedMrn ? patientHistory : { ...EMPTY_HISTORY, loading: true };
  const admissionView = admission.mrn === selectedMrn ? admission : { ...EMPTY_ADMISSION, loading: true };
  const admissionHistoryView =
    admissionHistory.mrn === selectedMrn ? admissionHistory : { ...EMPTY_ADMISSION_HISTORY, loading: true };

  const hasPriorRecord = historyView.count > 0;

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadQueue();
    setHistoryVersion((v) => v + 1);
    setOrdersVersion((v) => v + 1);
    setTimeout(() => setIsRefreshing(false), 450);
  };

  // Admit panel handoff. Orders are already on the token, so the admit panel gets none.
  const openAdmitPanel = () => {
    setSaveError('');
    setShowAdmitPanel(true);
  };

  const admitInitial = {
    primaryPick,
    secondaryPick,
    symptomPicks,
    subjective: soap.subjective,
    objective: soap.objective,
    assessment: soap.assessment,
    plan: soap.plan,
    tests: [],
    orders: [],
  };

  const handleAdmitted = (info) => {
    const tokenNumber = info?.token?.tokenNumber || selectedPatient?.tokenNumber || selectedPatient?.token || '';
    const bedLabel = info?.bedNumber || 'a bed';
    setShowAdmitPanel(false);
    resetConsultationForm();
    setHistoryVersion((v) => v + 1);
    setOrdersVersion((v) => v + 1);
    loadQueue();
    flashSuccess(`${selectedName} admitted to ${bedLabel}. Consultation saved and token ${tokenNumber} closed.`);
  };

  // Save one medicine or injection to the token. Throws a readable message on failure.
  const addOrderLine = async (line) => {
    setOrdersActionError('');
    try {
      await opsService.addOpdOrder(selectedId, toOrderPayload(line));
    } catch (err) {
      throw new Error(getErrorMessage(err));
    }
    setOrdersVersion((v) => v + 1);
  };

  // Delete one saved order from the token
  const removeOrder = async (row) => {
    setOrdersActionError('');
    setOrdersBusy(row.id);
    try {
      await opsService.deleteOpdOrder(row.id);
      setOrdersVersion((v) => v + 1);
    } catch (err) {
      setOrdersActionError(`Could not remove "${row.itemName}". ${getErrorMessage(err)}`);
    } finally {
      setOrdersBusy('');
    }
  };

  // Tick a test to save it; untick to delete it
  const toggleTest = async (name) => {
    const existing = opdOrders.find((o) => o.type === 'TEST' && o.itemName === name);
    const busyKey = `test:${name}`;
    setOrdersActionError('');
    setOrdersBusy(busyKey);
    try {
      if (existing) {
        await opsService.deleteOpdOrder(existing.id);
      } else {
        await opsService.addOpdOrder(selectedId, toOrderPayload({ type: 'TEST', itemName: name, quantity: 1 }));
      }
      setOrdersVersion((v) => v + 1);
    } catch (err) {
      setOrdersActionError(`Could not update "${name}". ${getErrorMessage(err)}`);
    } finally {
      setOrdersBusy('');
    }
  };

  // Save previous visit medicines as OPD orders
  const importPreviousMedicines = async () => {
    const items = (historyView.latest?.prescriptions || []).filter((px) => px.itemType === 'MEDICINE');
    if (items.length === 0 || ordersLocked) return;
    setOrdersActionError('');
    setOrdersBusy('import');
    const notAdded = [];
    for (const px of items) {
      try {
        await opsService.addOpdOrder(selectedId, {
          order_type: 'MEDICINE',
          item_name: px.name,
          dose: px.dosage || null,
          route: null,
          frequency: FREQUENCIES.includes(px.frequency) ? px.frequency : 'Once Daily (OD)',
          duration_days: parseDurationDays(px.duration),
          quantity: 1,
          instructions: px.instructions || 'After meals',
        });
      } catch (err) {
        notAdded.push(px.name);
      }
    }
    setOrdersVersion((v) => v + 1);
    if (notAdded.length > 0) {
      setOrdersActionError(`Not added (not in the price list, or failed): ${notAdded.join(', ')}.`);
    }
    setOrdersBusy('');
  };

  // Outside hospital record save
  const saveExternalRecord = async () => {
    setExternalError('');
    if (!selectedMrn) {
      setExternalError('No patient selected.');
      return;
    }
    if (!external.hospital.trim()) {
      setExternalError('Enter the name of the outside hospital.');
      return;
    }
    if (!external.visitDate) {
      setExternalError('Enter the date of the visit.');
      return;
    }
    if (!external.diagnosis.trim()) {
      setExternalError('Enter the diagnosis given at the outside hospital.');
      return;
    }
    setExternalSaving(true);
    try {
      await clinicalService.createEncounter({
        patient_mrn: selectedMrn,
        visit_source: 'EXTERNAL',
        facility: external.hospital.trim(),
        visit_date: external.visitDate,
        doctor_name: external.doctorName.trim() || 'Not recorded',
        primary_diagnosis: external.diagnosis.trim(),
        clinical_remarks: external.notes.trim(),
        prescriptions: [],
      });
      setExternal({ hospital: '', visitDate: '', doctorName: '', diagnosis: '', notes: '' });
      setExternalOpen(false);
      setHistoryVersion((v) => v + 1);
      flashSuccess('Outside-hospital record saved to patient history.');
    } catch (err) {
      setExternalError(`Record not saved: ${getErrorMessage(err)}`);
    } finally {
      setExternalSaving(false);
    }
  };

  // Complete consultation
  const handleCompleteConsultation = async (e) => {
    e.preventDefault();
    if (!selectedPatient || isSubmitting || isCompleted || ordersBusy) return;
    setSaveError('');
    if (!displayName) {
      setSaveError('Your login details are not loaded yet. Refresh the page and try again.');
      return;
    }
    if (!primaryPick) {
      setSaveError('Pick a primary diagnosis from the disease master before signing.');
      return;
    }

    const consultationOrders = opdOrders.filter((o) => CONSULTATION_ORDER_TYPES.includes(o.type));
    const testList = opdOrders.filter((o) => o.type === 'TEST').map((o) => o.itemName);

    const encounterPayload = {
      patient_mrn: selectedMrn,
      doctor_name: displayName,
      token_id: String(selectedPatient.id),
      token_number: selectedPatient.tokenNumber || selectedPatient.token || null,
      first_visit: isFirstVisit && !hasPriorRecord,
      subjective: soap.subjective.trim(),
      objective: soap.objective.trim(),
      assessment: soap.assessment.trim(),
      plan: soap.plan.trim(),
      primary_diagnosis: primaryPick.label,
      secondary_diagnosis: secondaryPick ? secondaryPick.label : null,
      symptoms: symptomPicks.map((p) => p.originalName),
      clinical_remarks: clinicalRemarks.trim(),
      recommended_tests: testList,
      prescriptions: consultationOrders.map(toPrescriptionPayload),
    };

    setIsSubmitting(true);
    try {
      await clinicalService.createEncounter(encounterPayload);
    } catch (err) {
      setSaveError(`Consultation not saved. ${getErrorMessage(err)}`);
      setIsSubmitting(false);
      if (err?.response?.status === 409) await loadQueue();
      return;
    }

    await loadQueue();
    setHistoryVersion((v) => v + 1);
    resetConsultationForm();
    setIsSubmitting(false);
    flashSuccess(
      opdOrders.length > 0
        ? `Consultation concluded and synced. ${opdOrders.length} order(s) sent to the visit bill.`
        : 'Consultation concluded and synced.'
    );
  };

  const filteredQueue = useMemo(() => {
    const query = searchTerm.toLowerCase();
    return sortedQueue.filter((p) => {
      const name = String(p.patientName || p.patient_name || '').toLowerCase();
      const mrn = String(p.mrn || p.patient_mrn || '').toLowerCase();
      const token = String(p.tokenNumber || p.token || '').toLowerCase();
      return name.includes(query) || mrn.includes(query) || token.includes(query);
    });
  }, [sortedQueue, searchTerm]);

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
            Examine active queue patients, review disease history, and issue digital prescriptions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleManualRefresh}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-sm hover:bg-slate-50 transition-all ${
              isRefreshing ? 'opacity-70' : ''
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync Queue</span>
          </button>
          {displayName && (
            <div className="px-3.5 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-rose-600" />
              <span>
                {displayName}
                {clinicianId && (
                  <>
                    {' '}• <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
                  </>
                )}
              </span>
            </div>
          )}
          {identityError && (
            <div className="px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-semibold">
              Login details not loaded
            </div>
          )}
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${
              backendOnline
                ? 'bg-emerald-50 border-emerald-200/80 text-emerald-800'
                : 'bg-amber-50 border-amber-200/80 text-amber-800'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${backendOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <span>{backendOnline ? 'API Connected' : 'API Offline'}</span>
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
            </div>
            {queueError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                The queue could not be refreshed. {queueError}
              </div>
            )}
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
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredQueue.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {opdQueue.length === 0 ? 'No open tokens in queue.' : 'No patients match the search term.'}
                </div>
              ) : (
                filteredQueue.map((patient) => {
                  const isSelected = selectedId === patient.id;
                  const emergency = isEmergencyToken(patient);
                  const tokenStr = String(patient.tokenNumber || patient.token || 'TK-000');
                  const ptName = patient.patientName || patient.patient_name || 'Patient';
                  const ptMrn = patient.mrn || patient.patient_mrn || 'MRN-000000';
                  return (
                    <button
                      key={patient.id}
                      type="button"
                      onClick={() => setSelectedId(patient.id)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-rose-50/70 border-rose-300 ring-2 ring-rose-500/20 shadow-sm'
                          : emergency
                            ? 'bg-red-50/60 border-red-200 hover:border-red-300'
                            : 'bg-white border-slate-200/70 hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 tabular-nums ${
                            isSelected
                              ? 'bg-rose-600 text-white shadow-sm'
                              : emergency
                                ? 'bg-red-100 text-red-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tokenStr.replace(/^(OPD-|TK-)/, '#')}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-slate-900 truncate">{ptName}</h4>
                            <span className="text-[10px] text-slate-500 font-medium tabular-nums">{ptMrn}</span>
                          </div>
                          <span className="text-[11px] text-slate-500 block">
                            Slot: {patient.estimatedTime || patient.estimated_time || 'Now'} • {patient.department || 'General OPD'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                          emergency ? 'bg-red-600 text-white border-red-700' : statusBadgeClass(patient.status)
                        }`}
                      >
                        {emergency ? 'Emergency' : formatStatus(patient.status)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Patient Workspace */}
        <div className="lg:col-span-8 space-y-6">
          {successMessage && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 shadow-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          {selectedPatient ? (
            <div className="space-y-6">
              {/* Active Patient Hero Card */}
              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center font-bold text-lg border border-rose-100">
                      {selectedName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900 capitalize">{selectedName}</h2>
                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 tabular-nums">
                          {selectedMrn}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Token{' '}
                        <span className="tabular-nums font-semibold">
                          {selectedPatient.tokenNumber || selectedPatient.token || selectedPatient.id}
                        </span>{' '}
                        • Registered for {selectedPatient.department || 'General OPD'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedIsEmergency && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-red-600 text-white border border-red-700">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Emergency</span>
                      </span>
                    )}
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${statusBadgeClass(selectedPatient.status)}`}>
                      {formatStatus(selectedPatient.status)}
                    </span>
                    <button
                      type="button"
                      onClick={() => (showAdmitPanel ? setShowAdmitPanel(false) : openAdmitPanel())}
                      disabled={admissionView.loading || admissionView.isAdmitted || isCompleted || isSubmitting}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 ${
                        admissionView.isAdmitted
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                      }`}
                    >
                      <Bed className="w-3.5 h-3.5" />
                      <span>
                        {admissionView.loading
                          ? 'Checking admission...'
                          : admissionView.isAdmitted
                            ? `Admitted to ${admissionView.bed || 'a bed'}`
                            : showAdmitPanel
                              ? 'Close admit panel'
                              : 'Admit to ward'}
                      </span>
                    </button>
                  </div>
                </div>

                {admissionView.isAdmitted && (
                  <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Patient is currently admitted to <span className="font-bold">{admissionView.bed}</span>. Orders and billing are active in the history below.
                    </span>
                  </div>
                )}

                {/* Prior Visit & Inpatient History */}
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
                      <span>
                        {hasPriorRecord
                          ? `${historyView.count} visit(s) on record • Latest: ${historyView.latest?.visitDate || '-'}`
                          : 'No prior visits'}
                      </span>
                    </div>
                  </div>

                  {historyView.loading ? (
                    <p className="text-xs text-amber-900">Loading patient history...</p>
                  ) : historyView.error ? (
                    <p className="text-xs text-rose-800">Could not load history. Click Sync Queue to retry.</p>
                  ) : !historyView.latest ? (
                    <p className="text-xs text-amber-900">No previous consultations recorded for this patient.</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                            Last Attending Clinician
                          </span>
                          <div className="font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                            <Stethoscope className="w-3.5 h-3.5 text-amber-700" />
                            <span>{historyView.latest.doctorName}</span>
                            {historyView.latest.specialty && (
                              <span className="text-slate-400 font-normal">({historyView.latest.specialty})</span>
                            )}
                          </div>
                          <div className="mt-2">
                            {historyView.latest.visitSource === 'EXTERNAL' ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
                                <Building2 className="w-3 h-3" />
                                Outside: {historyView.latest.facility || 'Not recorded'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                This Hospital
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-white/80 border border-amber-100">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                            Prior Diagnosis
                          </span>
                          <div className="font-bold text-slate-800 mt-0.5">{historyView.latest.primaryDiagnosis}</div>
                          {historyView.latest.visitDate && (
                            <div className="text-[11px] text-slate-500 mt-1">Visit date: {historyView.latest.visitDate}</div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                            <Pill className="w-3.5 h-3.5 text-amber-700" />
                            Previous Prescribed Medication Record
                          </span>
                          <button
                            type="button"
                            onClick={importPreviousMedicines}
                            disabled={
                              ordersLocked ||
                              !historyView.latest.prescriptions.some((px) => px.itemType === 'MEDICINE')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 transition-colors shadow-xs disabled:opacity-40"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy Medicines to Current Orders</span>
                          </button>
                        </div>
                        {historyView.latest.prescriptions.length === 0 ? (
                          <p className="text-[11px] text-amber-900">No medicines recorded at last visit.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {historyView.latest.prescriptions.map((med) => (
                              <div key={med.key} className="p-2.5 rounded-xl bg-white/90 border border-amber-200/70 text-xs space-y-1">
                                <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                  {med.itemType === 'INJECTION' ? (
                                    <Syringe className="w-3 h-3 text-violet-700 shrink-0" />
                                  ) : (
                                    <Pill className="w-3 h-3 text-amber-700 shrink-0" />
                                  )}
                                  <span className="truncate">{med.name}</span>
                                </div>
                                <div className="text-[11px] text-amber-900 font-medium tabular-nums">
                                  {med.itemType === 'INJECTION' && med.route ? `${med.route} • ` : ''}
                                  {[med.dosage, med.frequency].filter(Boolean).join(' • ') || '-'}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {[med.duration, med.instructions].filter(Boolean).join(' • ')}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Past Admissions */}
                  {admissionHistoryView.items.length > 0 && (
                    <div className="space-y-2 pt-3 border-t border-amber-200/60">
                      <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                        <Bed className="w-3.5 h-3.5 text-amber-700" />
                        Past Admissions & Inpatient Orders
                      </span>
                      {admissionHistoryView.items.map((adm) => (
                        <div key={adm.id} className="p-3 rounded-xl bg-white/90 border border-amber-200/70 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-900">
                                {adm.ward || 'Ward'} · {adm.bed || '-'}
                              </span>
                              <span className="text-slate-500 ml-2">
                                Admitted {formatDate(adm.admittedAt)}
                                {adm.dischargedAt ? ` · Discharged ${formatDate(adm.dischargedAt)}` : ''}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                adm.isActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {adm.isActive ? 'Active' : 'Discharged'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">Diagnosis: {adm.diagnosis}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Footer actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-amber-200/60">
                    {!hasPriorRecord && !historyView.loading && !historyView.error && (
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isFirstVisit}
                          onChange={(e) => setIsFirstVisit(e.target.checked)}
                          className="accent-rose-600"
                        />
                        <span>First-time visit (no prior record)</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setExternalError('');
                        setExternalOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-violet-200 text-violet-800 text-xs font-semibold hover:bg-violet-50 transition-colors"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{externalOpen ? 'Hide outside-hospital entry' : 'Patient visited another hospital'}</span>
                    </button>
                  </div>

                  {/* Outside Hospital Entry */}
                  {externalOpen && (
                    <div className="p-4 rounded-2xl bg-white border border-violet-200 space-y-3">
                      <div>
                        <h4 className="text-xs font-bold text-violet-900 uppercase tracking-wide">Outside-Hospital Record</h4>
                        <p className="text-[11px] text-slate-500">
                          Saved to patient history. Does not change current active Rx or queue.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Hospital Name
                          </label>
                          <input
                            type="text"
                            value={external.hospital}
                            onChange={(e) => setExternal((p) => ({ ...p, hospital: e.target.value }))}
                            placeholder="e.g. City General Hospital"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-violet-500/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Visit Date
                          </label>
                          <input
                            type="date"
                            value={external.visitDate}
                            onChange={(e) => setExternal((p) => ({ ...p, visitDate: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-violet-500/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Attending Doctor (Optional)
                          </label>
                          <input
                            type="text"
                            value={external.doctorName}
                            onChange={(e) => setExternal((p) => ({ ...p, doctorName: e.target.value }))}
                            placeholder="e.g. Dr. Ahmed"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-violet-500/20"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Diagnosis
                          </label>
                          <input
                            type="text"
                            value={external.diagnosis}
                            onChange={(e) => setExternal((p) => ({ ...p, diagnosis: e.target.value }))}
                            placeholder="e.g. Acute bronchitis"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-violet-500/20"
                          />
                        </div>
                      </div>
                      {externalError && (
                        <div className="p-2.5 rounded-xl bg-rose-50 text-xs text-rose-800">{externalError}</div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setExternalOpen(false)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveExternalRecord}
                          disabled={externalSaving}
                          className="px-4 py-1.5 rounded-xl bg-violet-700 text-white text-xs font-bold hover:bg-violet-800 disabled:opacity-50"
                        >
                          {externalSaving ? 'Saving...' : 'Save Record'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Vitals Panel (doctor only, OPD or ward reading) */}
              <VitalsPanel
                key={`${selectedId}-vitals`}
                mrn={selectedMrn}
                admissionId={admissionView.isAdmitted ? admissionView.admissionId : ''}
                admissionLabel={admissionView.isAdmitted ? admissionView.bed : ''}
                locked={isCompleted}
              />

              {/* Admit Panel Modal */}
              {showAdmitPanel && !admissionView.isAdmitted && (
                <AdmitToWardPanel
                  key={`${selectedId}-admit`}
                  patientMrn={selectedMrn}
                  patientName={selectedName}
                  tokenId={selectedId}
                  tokenNumber={selectedPatient.tokenNumber || selectedPatient.token || ''}
                  initial={admitInitial}
                  onAdmitted={handleAdmitted}
                  onClose={() => setShowAdmitPanel(false)}
                />
              )}

              {/* Consultation & Electronic Prescription Form */}
              <form onSubmit={handleCompleteConsultation} className="space-y-6">
                {/* 1. Clinical Examination & SOAP Notes */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <FileText className="w-4 h-4 text-rose-600" />
                      <span>1. Clinical Examination & SOAP Notes</span>
                    </h3>
                    <div className="sm:w-72">
                      <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                        Attending Doctor
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        readOnly
                        placeholder="Loading..."
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 text-slate-700"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {SOAP_FIELDS.map((f) => (
                      <div key={f.key}>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">
                          {f.label} <span className="text-[11px] font-normal text-slate-400">— {f.hint}</span>
                        </label>
                        <textarea
                          rows={3}
                          value={soap[f.key]}
                          placeholder={f.placeholder}
                          onChange={(e) => setSoap((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Clinical Remarks <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={clinicalRemarks}
                      placeholder="Additional instructions or physician chamber remarks..."
                      onChange={(e) => setClinicalRemarks(e.target.value)}
                      className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-all"
                    />
                  </div>
                </div>

                {/* 2. Diagnosis & Symptoms */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <HeartPulse className="w-4 h-4 text-rose-600" />
                      <span>2. Clinical Diagnosis & Symptoms</span>
                    </h3>
                    <span className="text-xs text-slate-400">Primary diagnosis is required.</span>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Primary Diagnosis <span className="text-rose-600 font-bold">*</span>
                      </label>
                      <DiseasePicker
                        value={primaryPick}
                        excludeId={secondaryPick?.id}
                        onPick={setPrimaryPick}
                        onClear={() => setPrimaryPick(null)}
                        disabled={isSubmitting || isCompleted}
                        placeholder="Search primary diagnosis (e.g. Hypertension, Diabetes, Malaria)..."
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Secondary Diagnosis <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
                      </label>
                      <DiseasePicker
                        value={secondaryPick}
                        excludeId={primaryPick?.id}
                        onPick={setSecondaryPick}
                        onClear={() => setSecondaryPick(null)}
                        disabled={isSubmitting || isCompleted}
                        placeholder="Search secondary / comorbid diagnosis..."
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Symptoms <span className="text-[11px] font-normal text-slate-400">(From Master Checklist)</span>
                      </label>
                      <SymptomPicker
                        picks={symptomPicks}
                        disabled={isSubmitting || isCompleted}
                        onAdd={(p) => setSymptomPicks((prev) => [...prev, p])}
                        onRemove={(name) => setSymptomPicks((prev) => prev.filter((p) => p.originalName !== name))}
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Orders & Prescriptions */}
                <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                        <Pill className="w-4 h-4 text-rose-600" />
                        <span>3. Orders & Electronic Prescriptions</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Each item is saved to the visit bill as soon as you add it. Medicines, injections and tests all go to billing.
                      </p>
                    </div>
                    {pricesError && <span className="text-xs text-rose-700">{pricesError}</span>}
                  </div>

                  {isCompleted && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                      <span>This visit is signed. Orders are read-only.</span>
                    </div>
                  )}

                  {ordersError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      {ordersError}
                    </div>
                  )}

                  {/* Tabs */}
                  <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-100">
                    {ORDER_TABS.map((t) => {
                      const Icon = t.icon;
                      const active = orderTab === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setOrderTab(t.key)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                            active ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                          }`}
                        >
                          {Icon && <Icon className="w-3.5 h-3.5" />}
                          <span>{t.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              active ? 'bg-slate-800 text-slate-200' : 'bg-white text-slate-600'
                            }`}
                          >
                            {countFor(t.key)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Add Order Bar for Medicines and Injections */}
                  {(orderTab === 'MEDICINE' || orderTab === 'INJECTION') && (
                    <AddOrderBar
                      key={orderTab}
                      type={orderTab}
                      items={itemsByType[orderTab] || []}
                      onAdd={addOrderLine}
                      disabled={ordersLocked || loadingPrices || !!pricesError}
                    />
                  )}

                  {/* Lab Tests Grid */}
                  {orderTab === 'TEST' && (
                    <div className="space-y-3">
                      {testGridRows.length === 0 && !loadingPrices && (
                        <div className="text-xs text-slate-400">No tests available in price list.</div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {testGridRows.map((t) => {
                          const on = testNames.has(t.itemName);
                          const rowBusy = ordersBusy === `test:${t.itemName}`;
                          return (
                            <label
                              key={t.key}
                              className={`flex items-center justify-between p-3 rounded-2xl border text-xs cursor-pointer transition-all ${
                                on
                                  ? 'bg-rose-50/70 border-rose-300 ring-1 ring-rose-500/20'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {rowBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                                ) : (
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={() => toggleTest(t.itemName)}
                                    disabled={ordersLocked}
                                    className="accent-rose-600 rounded"
                                  />
                                )}
                                <span className="font-semibold text-slate-800 truncate">{t.itemName}</span>
                                {t.offList && (
                                  <span className="text-[10px] font-bold text-amber-700 whitespace-nowrap">
                                    Off in price list
                                  </span>
                                )}
                              </div>
                              <span className="text-slate-400 tabular-nums shrink-0">{rupees(t.unitPrice)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Orders Table */}
                  {orderTab !== 'TEST' && (
                    <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white">
                      {ordersLoading && opdOrders.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">Loading saved orders...</div>
                      ) : tabRows.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">No items added in this category yet.</div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {tabRows.map((r) => (
                            <div
                              key={r.id}
                              className={`p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/50 ${
                                r.removedFromBill ? 'opacity-60' : ''
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      r.type === 'INJECTION'
                                        ? 'bg-violet-50 text-violet-800 border border-violet-200'
                                        : r.type === 'TEST'
                                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    }`}
                                  >
                                    {TYPE_LABEL[r.type] || r.type}
                                  </span>
                                  <span className="font-bold text-slate-900 truncate">{r.itemName}</span>
                                  {isOffPriceList(r) && (
                                    <span className="text-[10px] font-bold text-amber-700">Off in price list</span>
                                  )}
                                  {r.removedFromBill && (
                                    <span className="text-[10px] font-bold text-rose-700">Removed from bill by billing</span>
                                  )}
                                </div>
                                {lineDetail(r) && <div className="text-[11px] text-slate-500 mt-1">{lineDetail(r)}</div>}
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span
                                  className={`font-bold tabular-nums text-slate-800 ${
                                    r.removedFromBill ? 'line-through' : ''
                                  }`}
                                >
                                  {rupees(r.total)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeOrder(r)}
                                  disabled={ordersLocked}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-50"
                                  title="Remove"
                                >
                                  {ordersBusy === r.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          ))}
                          <div className="p-3.5 bg-slate-50/60 flex items-center justify-between text-xs font-bold text-slate-900">
                            <span>Estimated Subtotal</span>
                            <span className="tabular-nums">{rupees(tabTotal)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Save Error */}
                {saveError && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2 shadow-sm">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{saveError}</span>
                  </div>
                )}

                {/* Submit Action Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                  <div className="text-xs text-slate-500">
                    Signing as <span className="font-semibold text-slate-800">{displayName || '—'}</span>
                    {clinicianId && (
                      <>
                        {' '}• <span className="tabular-nums font-bold text-slate-900">{clinicianId}</span>
                      </>
                    )}
                    <span className="block text-slate-400 mt-0.5">
                      Consultation, e-prescriptions, and token completion are synced in one step.
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting || isCompleted || Boolean(ordersBusy)}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-md shadow-rose-600/20 transition-all disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <span>Saving consultation...</span>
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
                Select a waiting token from the queue on the left to begin examination and manage orders.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
