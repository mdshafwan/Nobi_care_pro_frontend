import { useEffect, useMemo, useState } from 'react';
import apiClient, { clinicalService, mastersService, opsService } from '../../services/api';



const SOAP_FIELDS = [
  { key: 'subjective', label: 'Subjective (S)', hint: "Symptoms and history in the patient's words" },
  { key: 'objective', label: 'Objective (O)', hint: 'Examination, vitals and findings' },
  { key: 'assessment', label: 'Assessment (A)', hint: 'Clinical impression' },
  { key: 'plan', label: 'Plan (P)', hint: 'Treatment and follow-up plan' },
];



const ORDER_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'MEDICINE', label: 'Medicines' },
  { key: 'INJECTION', label: 'Injections' },
  { key: 'IV_FLUID', label: 'IV Fluids' },
  { key: 'TEST', label: 'Tests' },
];



const TYPE_LABEL = { MEDICINE: 'Medicine', INJECTION: 'Injection', IV_FLUID: 'IV Fluid', TEST: 'Test' };
const SEARCH_PLACEHOLDER = {
  MEDICINE: 'Search medicines…',
  INJECTION: 'Search injections…',
  IV_FLUID: 'Search IV fluids…',
};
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
const EMPTY_VITALS = {
  systolic: '',
  diastolic: '',
  pulse: '',
  spo2: '',
  bloodSugar: '',
  bloodSugarType: '',
  temperature: '',
  notes: '',
};



const C = {
  navy: '#0f172a',
  text: '#1e293b',
  muted: '#64748b',
  border: '#e2e8f0',
  bg: '#f8fafc',
  white: '#ffffff',
  red: '#be123c',
  redBg: '#fff1f2',
  green: '#15803d',
  greenBg: '#f0fdf4',
  greenBorder: '#86efac',
  grey: '#f1f5f9',
};



const str = (v) => (typeof v === 'string' ? v : '');
const isBlank = (v) => String(v ?? '').trim() === '';
const digitsOnly = (v) => String(v ?? '').replace(/\D/g, '');



const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;



function errorText(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => `${(d.loc || []).slice(-1)[0] ?? 'field'}: ${d.msg}`)
      .join(' | ');
  }
  if (err?.message) return err.message;
  return 'Something went wrong. Nothing was saved.';
}



// A picked disease must be an object with a label. Strings from older callers are ignored.
function asPick(v) {
  return v && typeof v === 'object' && v.label ? v : null;
}



function asSymptomPicks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && typeof x === 'object' && x.originalName)
    .map((x) => ({
      originalName: x.originalName,
      label: x.label || x.displayName || x.originalName,
    }));
}



function testName(t) {
  if (typeof t === 'string') return t.trim();
  return String(t?.name || t?.testName || t?.test_name || '').trim();
}



function fromInitialOrder(o, idx) {
  const type = String(o?.order_type ?? o?.orderType ?? '').toUpperCase();
  const name = String(o?.item_name ?? o?.itemName ?? '').trim();
  if (!['MEDICINE', 'INJECTION', 'IV_FLUID'].includes(type) || !name) return null;
  return {
    id: `init-${idx}`,
    type,
    itemName: name,
    dose: String(o?.dose ?? '').trim(),
    route: String(o?.route ?? '').trim().toUpperCase(),
    frequency: String(o?.frequency ?? '').trim(),
    durationDays: o?.duration_days ?? o?.durationDays ?? null,
    quantity: Number(o?.quantity) || 1,
    instructions: String(o?.instructions ?? '').trim(),
  };
}



function startingLines(orders) {
  if (!Array.isArray(orders)) return [];
  return orders.map(fromInitialOrder).filter(Boolean);
}



function startingTests(tests, orders) {
  const names = [];
  if (Array.isArray(tests)) {
    tests.forEach((t) => {
      const n = testName(t);
      if (n) names.push(n);
    });
  }
  if (Array.isArray(orders)) {
    orders.forEach((o) => {
      const type = String(o?.order_type ?? o?.orderType ?? '').toUpperCase();
      const name = String(o?.item_name ?? o?.itemName ?? '').trim();
      if (type === 'TEST' && name) names.push(name);
    });
  }
  return [...new Set(names)];
}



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



// ---- Vitals helpers (Fahrenheit, backend limits) ----
function vitalsEntered(v) {
  return Object.values(v).some((x) => !isBlank(x));
}



function checkRange(label, raw, min, max, whole = false) {
  if (isBlank(raw)) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return `${label} must be a number.`;
  if (whole && !Number.isInteger(n)) return `${label} must be a whole number.`;
  if (n < min || n > max) return `${label} must be from ${min} to ${max}.`;
  return null;
}



function vitalsProblem(v) {
  if (!vitalsEntered(v)) return '';
  if (isBlank(v.systolic) || isBlank(v.diastolic)) {
    return 'Blood pressure needs both systolic and diastolic.';
  }
  const rangeErrors = [
    checkRange('Systolic', v.systolic, 50, 300, true),
    checkRange('Diastolic', v.diastolic, 30, 200, true),
    checkRange('Pulse', v.pulse, 20, 250, true),
    checkRange('SpO2', v.spo2, 50, 100, true),
    checkRange('Blood sugar', v.bloodSugar, 20, 600, true),
    checkRange('Temperature', v.temperature, 86, 113),
  ].filter(Boolean);
  if (rangeErrors.length) return rangeErrors[0];
  if (!isBlank(v.bloodSugar) && !v.bloodSugarType) {
    return 'Blood sugar must be marked fasting or random.';
  }
  if (isBlank(v.bloodSugar) && !isBlank(v.bloodSugarType)) {
    return 'Blood sugar type needs a blood sugar value.';
  }
  if (v.notes.trim().length > 255) return 'Vitals notes can be up to 255 characters.';
  return '';
}



// admissionId links the vitals to this admission, so they show in its history.
function buildVitalsPayload(v, mrn, admissionId) {
  const num = (x) => (isBlank(x) ? null : Number(x));
  const payload = {
    patient_mrn: mrn,
    systolic: num(v.systolic),
    diastolic: num(v.diastolic),
    heart_rate: num(v.pulse),
    spo2: num(v.spo2),
    blood_sugar: num(v.bloodSugar),
    blood_sugar_type: isBlank(v.bloodSugar) ? null : v.bloodSugarType,
    temperature: num(v.temperature),
    notes: isBlank(v.notes) ? null : v.notes.trim(),
  };
  if (admissionId) payload.admission_id = admissionId;
  return payload;
}



// Debounced search over a master list. Empty query clears results.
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
          setError(errorText(err));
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



const s = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15,23,42,0.55)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: 16,
    boxSizing: 'border-box',
  },
  modal: {
    background: C.white,
    borderRadius: 16,
    width: 'min(860px, 100%)',
    maxHeight: '92vh',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
    fontFamily: 'inherit',
    color: C.text,
  },
  header: {
    background: C.navy,
    color: C.white,
    padding: '18px 24px',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  headerTitle: { margin: 0, fontSize: 20, fontWeight: 700 },
  headerSub: { margin: '6px 0 0', fontSize: 13, color: '#cbd5e1' },
  closeBtn: {
    background: 'transparent',
    border: '1px solid #475569',
    color: C.white,
    borderRadius: 8,
    width: 32,
    height: 32,
    cursor: 'pointer',
    fontSize: 18,
    lineHeight: '28px',
    flexShrink: 0,
  },
  progressWrap: { padding: '14px 24px 0' },
  progressTrack: { height: 6, background: C.border, borderRadius: 999, overflow: 'hidden' },
  progressText: { fontSize: 12, color: C.muted, marginTop: 6 },
  body: { padding: '14px 24px 8px', overflowY: 'auto', flex: 1, background: C.bg },
  section: {
    border: `1px solid ${C.border}`,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    background: C.white,
  },
  sectionHead: { display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 999,
    background: C.navy,
    color: C.white,
    fontSize: 13,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sectionTitle: { fontSize: 15, fontWeight: 700, margin: 0 },
  sectionHint: { fontSize: 12, color: C.muted, margin: '2px 0 0' },
  label: { display: 'block', fontWeight: 600, fontSize: 13, margin: '12px 0 6px', color: C.text },
  hint: { fontWeight: 400, color: C.muted, fontSize: 12, marginLeft: 6 },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '9px 10px',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    fontSize: 14,
    fontFamily: 'inherit',
    background: C.white,
  },
  textarea: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '9px 10px',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    fontSize: 14,
    fontFamily: 'inherit',
    minHeight: 64,
    resize: 'vertical',
    background: C.white,
  },
  wardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, margin: '14px 0 8px' },
  wardName: { fontWeight: 700, fontSize: 14 },
  wardMeta: { fontSize: 12, color: C.muted },
  tileGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 },
  selectedBox: {
    marginTop: 12,
    background: C.redBg,
    color: C.red,
    borderRadius: 8,
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 600,
  },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 },
  tab: (active) => ({
    padding: '6px 12px',
    borderRadius: 999,
    border: `1px solid ${active ? C.navy : C.border}`,
    background: active ? C.navy : C.white,
    color: active ? C.white : C.text,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
  }),
  addBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'flex-end',
    background: C.bg,
    border: `1px solid ${C.border}`,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  field: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
  fieldWrap: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: 600,
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  smallInput: {
    padding: '8px 10px',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    fontSize: 13,
    fontFamily: 'inherit',
    background: C.white,
    boxSizing: 'border-box',
    width: 110,
  },
  grid2: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 },
  dropdown: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 4,
    background: C.white,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(15,23,42,0.15)',
    maxHeight: 240,
    overflowY: 'auto',
    zIndex: 10,
  },
  dropItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    padding: '9px 12px',
    border: 'none',
    borderBottom: `1px solid ${C.border}`,
    background: C.white,
    cursor: 'pointer',
    fontSize: 13,
    fontFamily: 'inherit',
    textAlign: 'left',
    color: C.text,
  },
  dropItemDisabled: { cursor: 'not-allowed', color: '#94a3b8', background: C.bg },
  dropEmpty: { padding: '10px 12px', fontSize: 13, color: C.muted },
  codeTag: { fontSize: 11, fontWeight: 600, color: C.muted, whiteSpace: 'nowrap', letterSpacing: 0.2 },
  precautionText: { fontSize: 12, color: C.muted, marginTop: 6 },
  pickedBox: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 10px',
    borderRadius: 8,
    background: C.greenBg,
    border: `1px solid ${C.greenBorder}`,
    fontSize: 13,
    color: C.text,
    minHeight: 20,
  },
  chipRow: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  symptomChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    background: '#eef2ff',
    color: '#3730a3',
    borderRadius: 999,
    padding: '4px 6px 4px 10px',
  },
  chipX: {
    background: 'none',
    border: 'none',
    color: '#3730a3',
    cursor: 'pointer',
    fontSize: 14,
    lineHeight: 1,
    padding: '0 4px',
    fontFamily: 'inherit',
  },
  linkBtn: {
    marginLeft: 'auto',
    background: 'none',
    border: 'none',
    color: C.red,
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    fontFamily: 'inherit',
  },
  addBtn: {
    padding: '8px 14px',
    borderRadius: 8,
    border: 'none',
    background: C.navy,
    color: C.white,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    fontFamily: 'inherit',
    whiteSpace: 'nowrap',
  },
  addError: { width: '100%', fontSize: 12, color: '#991b1b' },
  removeBtn: {
    padding: '4px 10px',
    borderRadius: 6,
    border: '1px solid #fecaca',
    background: C.white,
    color: C.red,
    cursor: 'pointer',
    fontSize: 12,
    fontFamily: 'inherit',
  },
  orderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: '10px 12px',
    borderTop: `1px solid ${C.border}`,
    fontSize: 13,
  },
  orderName: { fontWeight: 600 },
  orderDetail: { fontSize: 12, color: C.muted, marginTop: 2 },
  typePill: {
    fontSize: 11,
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: 999,
    background: '#e0e7ff',
    color: '#3730a3',
    marginRight: 8,
  },
  emptyRows: { padding: '14px 12px', fontSize: 13, color: C.muted, borderTop: `1px solid ${C.border}` },
  listTotal: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '10px 12px',
    borderTop: `1px solid ${C.border}`,
    fontWeight: 700,
    fontSize: 14,
  },
  testGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 },
  testItem: (on) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '9px 12px',
    borderRadius: 8,
    border: `1px solid ${on ? C.navy : C.border}`,
    background: on ? '#eef2ff' : C.white,
    cursor: 'pointer',
    fontSize: 13,
  }),
  note: {
    background: '#fffbeb',
    color: '#92400e',
    borderRadius: 8,
    padding: '10px 12px',
    fontSize: 13,
    marginBottom: 14,
  },
  error: {
    background: '#fef2f2',
    color: '#991b1b',
    borderRadius: 8,
    padding: '10px 12px',
    fontSize: 13,
    marginBottom: 14,
    border: '1px solid #fecaca',
  },
  footer: {
    borderTop: `1px solid ${C.border}`,
    padding: '14px 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    background: C.white,
  },
  footerLeft: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minWidth: 0 },
  chip: {
    fontSize: 12,
    background: C.redBg,
    color: C.red,
    borderRadius: 999,
    padding: '3px 10px',
  },
  readyText: { fontSize: 13, color: C.green, fontWeight: 600 },
  btnGhost: {
    padding: '10px 18px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    background: C.white,
    cursor: 'pointer',
    fontSize: 14,
    fontFamily: 'inherit',
  },
  btnPrimary: (enabled) => ({
    padding: '10px 20px',
    borderRadius: 8,
    border: 'none',
    background: enabled ? C.red : '#fda4af',
    color: C.white,
    cursor: enabled ? 'pointer' : 'not-allowed',
    fontSize: 14,
    fontWeight: 700,
    fontFamily: 'inherit',
  }),
};



function tileStyle(isFree, isSelected) {
  return {
    textAlign: 'left',
    padding: '10px 12px',
    borderRadius: 10,
    border: `2px solid ${isSelected ? C.red : isFree ? C.greenBorder : C.border}`,
    background: isSelected ? C.redBg : isFree ? C.white : C.grey,
    cursor: isFree ? 'pointer' : 'not-allowed',
    opacity: isFree ? 1 : 0.65,
    fontFamily: 'inherit',
    color: C.text,
  };
}



function statusPill(isFree) {
  return {
    fontSize: 11,
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: 999,
    background: isFree ? C.greenBg : '#e2e8f0',
    color: isFree ? C.green : C.muted,
    whiteSpace: 'nowrap',
  };
}



function Field({ label, children }) {
  return (
    <div style={s.fieldWrap}>
      <span style={s.fieldLabel}>{label}</span>
      {children}
    </div>
  );
}



// Pick-only diagnosis search. Typed text that is not picked is not kept.
function DiseasePicker({ value, excludeId, onPick, onClear, disabled, placeholder }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { results, searching, error } = useMasterSearch(
    mastersService.getDiseases,
    query,
    !value
  );



  if (value) {
    return (
      <div>
        <div style={s.pickedBox}>
          <span style={{ fontWeight: 600 }}>{value.label}</span>
          {value.code && <span style={s.codeTag}>ICD-10 {value.code}</span>}
          <button
            type="button"
            style={s.linkBtn}
            disabled={disabled}
            onClick={() => {
              onClear();
              setQuery('');
            }}
          >
            Change
          </button>
        </div>
        {Array.isArray(value.precautions) && value.precautions.length > 0 && (
          <div style={s.precautionText}>
            Precautions (doctor only): {value.precautions.join(' · ')}
          </div>
        )}
      </div>
    );
  }



  const visible = results.filter((d) => d.id !== excludeId);
  const showDrop = open && query.trim() !== '';



  return (
    <div style={{ position: 'relative' }}>
      <input
        style={s.input}
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      />
      {showDrop && (
        <div style={s.dropdown}>
          {searching && <div style={s.dropEmpty}>Searching…</div>}
          {!searching && error && <div style={{ ...s.dropEmpty, color: '#991b1b' }}>{error}</div>}
          {!searching && !error && visible.length === 0 && (
            <div style={s.dropEmpty}>No match in the disease list.</div>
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
                  style={{ ...s.dropItem, ...(hasCode ? {} : s.dropItemDisabled) }}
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
                >
                  <span>{d.displayName || d.originalName}</span>
                  <span style={s.codeTag}>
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



// Pick-only symptom multi-select. Picks are kept by original name.
function SymptomPicker({ picks, onAdd, onRemove, disabled }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { results, searching, error } = useMasterSearch(
    mastersService.getSymptoms,
    query,
    true
  );



  const pickedNames = new Set(picks.map((p) => p.originalName));
  const visible = results.filter((r) => !pickedNames.has(r.originalName));
  const showDrop = open && query.trim() !== '';



  return (
    <div>
      {picks.length > 0 && (
        <div style={s.chipRow}>
          {picks.map((p) => (
            <span key={p.originalName} style={s.symptomChip}>
              {p.label}
              <button
                type="button"
                style={s.chipX}
                disabled={disabled}
                onClick={() => onRemove(p.originalName)}
                aria-label={`Remove ${p.label}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div style={{ position: 'relative' }}>
        <input
          style={s.input}
          value={query}
          placeholder="Type a symptom to search…"
          disabled={disabled}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        />
        {showDrop && (
          <div style={s.dropdown}>
            {searching && <div style={s.dropEmpty}>Searching…</div>}
            {!searching && error && <div style={{ ...s.dropEmpty, color: '#991b1b' }}>{error}</div>}
            {!searching && !error && visible.length === 0 && (
              <div style={s.dropEmpty}>No match in the symptom list.</div>
            )}
            {!searching &&
              !error &&
              visible.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  style={s.dropItem}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onAdd({
                      originalName: r.originalName,
                      label: r.displayName || r.originalName,
                    });
                    setQuery('');
                    setOpen(false);
                  }}
                >
                  <span>{r.displayName || r.originalName}</span>
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}



// Type-to-filter picker over the price list.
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
      <div style={s.pickedBox}>
        <span style={{ fontWeight: 600 }}>{picked.itemName}</span>
        <span style={{ color: C.muted, fontSize: 12 }}>· {money(picked.unitPrice)}</span>
        <button
          type="button"
          style={s.linkBtn}
          onClick={() => {
            onPick(null);
            setQuery('');
          }}
        >
          Change
        </button>
      </div>
    );
  }



  const noItems = items.length === 0;



  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <input
        style={s.input}
        value={query}
        placeholder={noItems ? 'No items in the price list' : placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        disabled={disabled || noItems}
      />
      {open && query.trim() !== '' && results.length === 0 && (
        <div style={s.dropdown}>
          <div style={s.dropEmpty}>No match in the price list.</div>
        </div>
      )}
      {open && results.length > 0 && (
        <div style={s.dropdown}>
          {results.map((i) => (
            <button
              type="button"
              key={i.id}
              style={s.dropItem}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(i);
                setQuery('');
                setOpen(false);
              }}
            >
              <span>{i.itemName}</span>
              <span style={{ color: C.muted, whiteSpace: 'nowrap' }}>{money(i.unitPrice)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}



// One add-row per order type. Re-mounted on tab change (key={type}), so fields reset.
function AddOrderBar({ type, items, onAdd, disabled }) {
  const [picked, setPicked] = useState(null);
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [route, setRoute] = useState('');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');



  const showDose = type !== 'IV_FLUID';
  const showFrequency = type !== 'IV_FLUID';
  const showDuration = type === 'MEDICINE';
  const showRoute = type === 'INJECTION';
  const showInstructions = type === 'MEDICINE';



  function submit() {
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
        setError('Days is required for a medicine: a whole number from 1 to 365.');
        return;
      }
    }
    if (showRoute && !route) {
      setError('Choose a route for this injection: IV, IM or SC.');
      return;
    }



    onAdd({
      type,
      itemName: picked.itemName,
      dose: showDose ? dose.trim() : '',
      route: showRoute ? route : '',
      frequency: showFrequency ? frequency : '',
      durationDays: days,
      quantity: qty,
      instructions: showInstructions ? instructions.trim() : '',
    });



    setPicked(null);
    setDose('');
    setFrequency('');
    setDuration('');
    setQuantity('1');
    setRoute('');
    setInstructions('');
  }



  return (
    <div style={s.addBar}>
      <div style={{ ...s.field, flex: '1 1 240px' }}>
        <span style={s.fieldLabel}>Item</span>
        <PriceSearch
          items={items}
          picked={picked}
          onPick={setPicked}
          disabled={disabled}
          placeholder={SEARCH_PLACEHOLDER[type]}
        />
      </div>



      {showRoute && (
        <div style={s.field}>
          <span style={s.fieldLabel}>Route</span>
          <select
            style={{ ...s.smallInput, width: 90 }}
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            disabled={disabled}
          >
            <option value="">Select</option>
            {ROUTES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
      )}



      {showDose && (
        <div style={s.field}>
          <span style={s.fieldLabel}>Dose</span>
          <input
            style={s.smallInput}
            value={dose}
            placeholder="e.g. 1 tab"
            onChange={(e) => setDose(e.target.value)}
            disabled={disabled}
          />
        </div>
      )}



      {showFrequency && (
        <div style={s.field}>
          <span style={s.fieldLabel}>Frequency</span>
          <select
            style={{ ...s.smallInput, width: 170 }}
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
            disabled={disabled}
          >
            <option value="">—</option>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
      )}



      {showDuration && (
        <div style={s.field}>
          <span style={s.fieldLabel}>Days</span>
          <input
            style={{ ...s.smallInput, width: 80 }}
            type="number"
            min={1}
            max={365}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            disabled={disabled}
          />
        </div>
      )}



      <div style={s.field}>
        <span style={s.fieldLabel}>Qty</span>
        <input
          style={{ ...s.smallInput, width: 70 }}
          type="number"
          min={1}
          max={999}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          disabled={disabled}
        />
      </div>



      {showInstructions && (
        <div style={{ ...s.field, flex: '1 1 160px' }}>
          <span style={s.fieldLabel}>Instructions</span>
          <input
            style={{ ...s.smallInput, width: '100%' }}
            value={instructions}
            placeholder="Optional"
            onChange={(e) => setInstructions(e.target.value)}
            disabled={disabled}
          />
        </div>
      )}



      <button type="button" style={s.addBtn} onClick={submit} disabled={disabled}>
        + Add
      </button>



      {error && <div style={s.addError}>{error}</div>}
    </div>
  );
}



export default function AdmitToWardPanel({
  patientMrn,
  patientName,
  tokenId,
  tokenNumber,
  initial = {},
  onAdmitted,
  onClose,
}) {
  const [beds, setBeds] = useState([]);
  const [loadingBeds, setLoadingBeds] = useState(true);
  const [bedsError, setBedsError] = useState('');



  const [prices, setPrices] = useState([]);
  const [loadingPrices, setLoadingPrices] = useState(true);
  const [pricesError, setPricesError] = useState('');



  const [bedId, setBedId] = useState('');



  const [primaryPick, setPrimaryPick] = useState(() => asPick(initial.primaryPick));
  const [secondaryPick, setSecondaryPick] = useState(() => asPick(initial.secondaryPick));
  const [symptomPicks, setSymptomPicks] = useState(() => asSymptomPicks(initial.symptomPicks));



  const [soap, setSoap] = useState(() => ({
    subjective: str(initial.subjective),
    objective: str(initial.objective),
    assessment: str(initial.assessment),
    plan: str(initial.plan),
  }));
  const [remarks, setRemarks] = useState('');



  const [attendantName, setAttendantName] = useState('');
  const [attendantRelation, setAttendantRelation] = useState('');
  const [attendantPhone, setAttendantPhone] = useState('');
  const [attendantLoading, setAttendantLoading] = useState(true);
  const [attendantError, setAttendantError] = useState('');



  const [vit, setVit] = useState(EMPTY_VITALS);



  const [lines, setLines] = useState(() => startingLines(initial.orders));
  const [selectedTests, setSelectedTests] = useState(() =>
    startingTests(initial.tests, initial.orders)
  );



  const [orderTab, setOrderTab] = useState('ALL');



  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  // Set once the admission is saved. Holds the result so the popup can be closed safely.
  const [admitted, setAdmitted] = useState(null);



  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await opsService.getBeds();
        if (alive) setBeds(Array.isArray(list) ? list : []);
      } catch (err) {
        if (alive) setBedsError(errorText(err));
      } finally {
        if (alive) setLoadingBeds(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);



  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await opsService.getPriceList();
        if (alive) setPrices(Array.isArray(list) ? list : []);
      } catch (err) {
        if (alive) setPricesError(errorText(err));
      } finally {
        if (alive) setLoadingPrices(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);



  // Attendant details come from the patient profile. Fill only empty fields, so typing is not overwritten.
  useEffect(() => {
    if (!patientMrn) {
      setAttendantLoading(false);
      return undefined;
    }
    let alive = true;
    (async () => {
      try {
        const res = await apiClient.get(`/api/ops/patients/${patientMrn}/attendant`);
        const a = res.data || {};
        if (!alive) return;
        setAttendantName((v) => v || str(a.attendantName ?? a.attendant_name));
        setAttendantRelation((v) => v || str(a.attendantRelation ?? a.attendant_relation));
        setAttendantPhone((v) => v || str(a.attendantPhone ?? a.attendant_phone));
      } catch (err) {
        if (alive) setAttendantError(errorText(err));
      } finally {
        if (alive) setAttendantLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [patientMrn]);



  // One close path for ×, Cancel, Escape and the final Close button.
  // After an admission, the parent is told the result so it can refresh its queue.
  function closePanel() {
    if (admitted) {
      onAdmitted?.(admitted);
    } else {
      onClose?.();
    }
  }



  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !submitting) closePanel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submitting, admitted, onClose, onAdmitted]);



  const wards = useMemo(() => {
    const map = new Map();
    beds.forEach((b) => {
      const name = b.wardName || b.ward || 'Ward';
      if (!map.has(name)) map.set(name, { name, beds: [] });
      map.get(name).beds.push(b);
    });
    return Array.from(map.values()).map((w) => {
      const sorted = [...w.beds].sort((a, b) =>
        String(a.bedNumber).localeCompare(String(b.bedNumber), undefined, { numeric: true })
      );
      return {
        ...w,
        beds: sorted,
        rate: sorted[0]?.dailyRate,
        free: sorted.filter((b) => b.status === 'VACANT').length,
      };
    });
  }, [beds]);



  const selectedBed = beds.find((b) => b.id === bedId) || null;



  const itemsByType = useMemo(() => {
    const m = { MEDICINE: [], INJECTION: [], IV_FLUID: [], TEST: [] };
    prices.forEach((p) => {
      if (m[p.itemType]) m[p.itemType].push(p);
    });
    return m;
  }, [prices]);



  const priceLookup = useMemo(() => {
    const m = new Map();
    prices.forEach((p) => m.set(`${p.itemType}|${p.itemName}`, Number(p.unitPrice) || 0));
    return m;
  }, [prices]);



  const allRows = useMemo(
    () => [
      ...lines.map((l) => {
        const unit = priceLookup.get(`${l.type}|${l.itemName}`);
        return {
          key: l.id,
          type: l.type,
          name: l.itemName,
          detail: lineDetail(l),
          total: unit == null ? null : unit * l.quantity,
        };
      }),
      ...selectedTests.map((n) => ({
        key: n,
        type: 'TEST',
        name: n,
        detail: 'Lab test',
        total: priceLookup.get(`TEST|${n}`) ?? null,
      })),
    ],
    [lines, selectedTests, priceLookup]
  );



  const tabRows = orderTab === 'ALL' ? allRows : allRows.filter((r) => r.type === orderTab);
  const tabTotal = tabRows.reduce((sum, r) => sum + (r.total || 0), 0);



  function countFor(type) {
    return type === 'ALL' ? allRows.length : allRows.filter((r) => r.type === type).length;
  }



  const injectionRoutesOk = lines.every((l) => l.type !== 'INJECTION' || !!l.route);
  const attendantPhoneOk = isBlank(attendantPhone) || digitsOnly(attendantPhone).length >= 7;
  const vitalsOn = vitalsEntered(vit);
  const vitalsMsg = vitalsProblem(vit);
  const vitalsLocked = submitting || !!admitted;



  const requiredChecks = [
    { ok: !!bedId },
    { ok: !!primaryPick },
    ...SOAP_FIELDS.map((f) => ({ ok: !!soap[f.key].trim() })),
  ];
  const doneCount = requiredChecks.filter((c) => c.ok).length;
  const percent = Math.round((doneCount / requiredChecks.length) * 100);



  const missing = [];
  if (!bedId) missing.push('bed');
  if (!primaryPick) missing.push('primary diagnosis');
  SOAP_FIELDS.forEach((f) => {
    if (!soap[f.key].trim()) missing.push(f.label);
  });
  if (!attendantPhoneOk) missing.push('attendant phone (7+ digits)');
  if (vitalsMsg) missing.push('vitals (check values)');
  if (!tokenId) missing.push('token');
  if (!injectionRoutesOk) missing.push('route for each injection');
  const canConfirm = missing.length === 0 && !submitting && !admitted;



  function updateSoap(key, value) {
    setSoap((prev) => ({ ...prev, [key]: value }));
  }



  function updateVit(key, value) {
    setVit((prev) => ({ ...prev, [key]: value }));
  }



  function addLine(line) {
    setLines((prev) => [...prev, { ...line, id: `L-${Date.now()}-${prev.length}` }]);
  }



  function toggleTest(name) {
    setSelectedTests((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }



  function removeRow(r) {
    if (r.type === 'TEST') {
      setSelectedTests((prev) => prev.filter((n) => n !== r.name));
    } else {
      setLines((prev) => prev.filter((l) => l.id !== r.key));
    }
  }



  function buildAdmitPayload() {
    return {
      bed_id: bedId,
      patient_mrn: patientMrn,
      token_id: tokenId,
      primary_diagnosis: primaryPick.label,
      secondary_diagnosis: secondaryPick ? secondaryPick.label : null,
      symptoms: symptomPicks.map((p) => p.originalName),
      subjective: soap.subjective.trim(),
      objective: soap.objective.trim(),
      assessment: soap.assessment.trim(),
      plan: soap.plan.trim(),
      clinical_remarks: remarks.trim(),
      orders: lines.map(toOrderPayload),
      tests: selectedTests,
      attendant_name: attendantName.trim() || null,
      attendant_relation: attendantRelation.trim() || null,
      attendant_phone: attendantPhone.trim() || null,
    };
  }



  async function handleConfirm() {
    if (!canConfirm) return;
    setSubmitting(true);
    setFormError('');



    // Step 1: the admission. If this fails, nothing was saved and the form stays editable.
    let result;
    try {
      result = await opsService.admitPatient(buildAdmitPayload());
    } catch (err) {
      setFormError(errorText(err));
      setSubmitting(false);
      return;
    }



    const info = {
      ...(result || {}),
      bedId,
      bedNumber: selectedBed?.bedNumber,
      ward: selectedBed?.wardName || selectedBed?.ward,
      diagnosis: primaryPick.label,
    };
    // The patient is admitted from here on. Lock the form so nothing is admitted twice.
    setAdmitted(info);



    // Step 2: vitals, linked to the new admission.
    if (vitalsOn) {
      try {
        const admissionId = result?.admission?.id ?? null;
        await clinicalService.logPatientVitals(buildVitalsPayload(vit, patientMrn, admissionId));
      } catch (err) {
        setFormError(
          `Admitted to ${info.bedNumber || 'the bed'}, but the vitals were not saved: ${errorText(err)} Add them from the ward vitals panel.`
        );
        setSubmitting(false);
        return;
      }
    }



    setSubmitting(false);
    onAdmitted?.(info);
  }



  const ordersDisabled = submitting || loadingPrices || !!pricesError || !!admitted;



  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-labelledby="admit-title">
      <div style={s.modal}>
        <div style={s.header}>
          <div>
            <h2 id="admit-title" style={s.headerTitle}>Admit to Ward</h2>
            <p style={s.headerSub}>
              {patientName || 'Patient'} · {patientMrn || '—'}
              {tokenNumber ? ` · Token ${tokenNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            style={s.closeBtn}
            onClick={closePanel}
            disabled={submitting}
            aria-label="Close"
          >
            ×
          </button>
        </div>



        <div style={s.progressWrap}>
          <div style={s.progressTrack}>
            <div
              style={{
                height: '100%',
                width: `${percent}%`,
                background: percent === 100 ? C.green : C.red,
                transition: 'width 0.2s ease',
              }}
            />
          </div>
          <div style={s.progressText}>
            {doneCount} of {requiredChecks.length} required items complete
          </div>
        </div>



        <div style={s.body}>
          {/* 1. Bed */}
          <div style={s.section}>
            <div style={s.sectionHead}>
              <div style={s.stepNum}>1</div>
              <div>
                <h3 style={s.sectionTitle}>Choose a bed</h3>
                <p style={s.sectionHint}>Green beds are free. Greyed beds are occupied.</p>
              </div>
            </div>



            {loadingBeds && <div style={s.sectionHint}>Loading beds…</div>}
            {bedsError && <div style={{ ...s.sectionHint, color: '#991b1b' }}>{bedsError}</div>}
            {!loadingBeds && !bedsError && wards.length === 0 && (
              <div style={s.sectionHint}>No beds found.</div>
            )}



            {wards.map((w) => (
              <div key={w.name}>
                <div style={s.wardHead}>
                  <span style={s.wardName}>{w.name}</span>
                  <span style={s.wardMeta}>
                    {money(w.rate)}/day · {w.free} of {w.beds.length} free
                  </span>
                </div>
                <div style={s.tileGrid}>
                  {w.beds.map((b) => {
                    const isFree = b.status === 'VACANT';
                    const isSelected = b.id === bedId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={!isFree || submitting || !!admitted}
                        onClick={() => setBedId(b.id)}
                        style={tileStyle(isFree, isSelected)}
                        aria-pressed={isSelected}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 14 }}>{b.bedNumber}</span>
                          <span style={statusPill(isFree)}>{isFree ? 'Free' : 'Occupied'}</span>
                        </div>
                        {isSelected && (
                          <div style={{ fontSize: 12, color: C.red, fontWeight: 700, marginTop: 4 }}>
                            ✓ Selected
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}



            {selectedBed && (
              <div style={s.selectedBox}>
                {selectedBed.bedNumber} · {selectedBed.wardName || selectedBed.ward} ·{' '}
                {money(selectedBed.dailyRate)}/day
              </div>
            )}
          </div>



          {/* 2. Diagnosis and symptoms */}
          <div style={s.section}>
            <div style={s.sectionHead}>
              <div style={s.stepNum}>2</div>
              <div>
                <h3 style={s.sectionTitle}>Diagnosis and symptoms</h3>
                <p style={s.sectionHint}>
                  Pick from the lists. Typed text that is not picked is not saved.
                </p>
              </div>
            </div>



            <label style={s.label}>Primary diagnosis (required)</label>
            <DiseasePicker
              value={primaryPick}
              excludeId={secondaryPick?.id}
              onPick={setPrimaryPick}
              onClear={() => setPrimaryPick(null)}
              disabled={submitting || !!admitted}
              placeholder="Type a diagnosis, e.g. diab…"
            />



            <label style={s.label}>
              Secondary diagnosis <span style={s.hint}>Optional</span>
            </label>
            <DiseasePicker
              value={secondaryPick}
              excludeId={primaryPick?.id}
              onPick={setSecondaryPick}
              onClear={() => setSecondaryPick(null)}
              disabled={submitting || !!admitted}
              placeholder="Type a second diagnosis…"
            />



            <label style={s.label}>
              Symptoms <span style={s.hint}>Optional. Structured list for search and the symptom checker.</span>
            </label>
            <SymptomPicker
              picks={symptomPicks}
              disabled={submitting || !!admitted}
              onAdd={(p) => setSymptomPicks((prev) => [...prev, p])}
              onRemove={(name) =>
                setSymptomPicks((prev) => prev.filter((p) => p.originalName !== name))
              }
            />
          </div>



          {/* 3. SOAP */}
          <div style={s.section}>
            <div style={s.sectionHead}>
              <div style={s.stepNum}>3</div>
              <div>
                <h3 style={s.sectionTitle}>SOAP notes</h3>
                <p style={s.sectionHint}>All four fields are required.</p>
              </div>
            </div>



            {SOAP_FIELDS.map((f) => (
              <div key={f.key}>
                <label style={s.label}>
                  {f.label}
                  <span style={s.hint}>{f.hint}</span>
                  {soap[f.key].trim() && <span style={{ color: C.green, marginLeft: 8 }}>✓</span>}
                </label>
                <textarea
                  style={s.textarea}
                  value={soap[f.key]}
                  onChange={(e) => updateSoap(f.key, e.target.value)}
                  disabled={submitting || !!admitted}
                />
              </div>
            ))}



            <label style={s.label}>
              Clinical remarks <span style={s.hint}>Optional</span>
            </label>
            <textarea
              style={s.textarea}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              disabled={submitting || !!admitted}
            />
          </div>



          {/* 4. Attendant and vitals */}
          <div style={s.section}>
            <div style={s.sectionHead}>
              <div style={s.stepNum}>4</div>
              <div>
                <h3 style={s.sectionTitle}>Attendant and vitals</h3>
                <p style={s.sectionHint}>
                  {attendantLoading
                    ? 'Loading attendant from the patient profile…'
                    : 'Attendant is taken from the patient profile. Correct it here if needed.'}
                </p>
              </div>
            </div>



            {attendantError && (
              <div style={{ ...s.sectionHint, color: '#991b1b', marginBottom: 8 }}>
                Attendant could not load: {attendantError}
              </div>
            )}



            <div style={s.grid2}>
              <Field label="Attendant name">
                <input
                  style={s.input}
                  value={attendantName}
                  onChange={(e) => setAttendantName(e.target.value)}
                  disabled={submitting || !!admitted}
                />
              </Field>
              <Field label="Relation">
                <input
                  style={s.input}
                  value={attendantRelation}
                  onChange={(e) => setAttendantRelation(e.target.value)}
                  disabled={submitting || !!admitted}
                />
              </Field>
              <Field label="Attendant phone">
                <input
                  style={s.input}
                  inputMode="tel"
                  value={attendantPhone}
                  onChange={(e) => setAttendantPhone(e.target.value)}
                  disabled={submitting || !!admitted}
                />
              </Field>
            </div>
            {!attendantPhoneOk && (
              <div style={{ ...s.sectionHint, color: '#991b1b', marginTop: 6 }}>
                Attendant phone must have at least 7 digits.
              </div>
            )}



            <label style={s.label}>
              Vitals <span style={s.hint}>Enter only what was measured. Blank fields stay empty.</span>
            </label>
            <div style={s.grid2}>
              <Field label="Systolic (mmHg)">
                <input
                  style={s.input}
                  inputMode="numeric"
                  placeholder="e.g. 120"
                  value={vit.systolic}
                  onChange={(e) => updateVit('systolic', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
              <Field label="Diastolic (mmHg)">
                <input
                  style={s.input}
                  inputMode="numeric"
                  placeholder="e.g. 80"
                  value={vit.diastolic}
                  onChange={(e) => updateVit('diastolic', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
              <Field label="Pulse (bpm)">
                <input
                  style={s.input}
                  inputMode="numeric"
                  placeholder="Optional"
                  value={vit.pulse}
                  onChange={(e) => updateVit('pulse', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
              <Field label="SpO2 (%)">
                <input
                  style={s.input}
                  inputMode="numeric"
                  placeholder="Optional"
                  value={vit.spo2}
                  onChange={(e) => updateVit('spo2', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
              <Field label="Blood sugar (mg/dL)">
                <input
                  style={s.input}
                  inputMode="numeric"
                  placeholder="Optional"
                  value={vit.bloodSugar}
                  onChange={(e) => updateVit('bloodSugar', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
              <Field label="Sugar type">
                <select
                  style={s.input}
                  value={vit.bloodSugarType}
                  onChange={(e) => updateVit('bloodSugarType', e.target.value)}
                  disabled={vitalsLocked}
                >
                  <option value="">—</option>
                  <option value="FASTING">Fasting</option>
                  <option value="RANDOM">Random</option>
                </select>
              </Field>
              <Field label="Temperature (°F)">
                <input
                  style={s.input}
                  inputMode="decimal"
                  placeholder="e.g. 98.6"
                  value={vit.temperature}
                  onChange={(e) => updateVit('temperature', e.target.value)}
                  disabled={vitalsLocked}
                />
              </Field>
            </div>
            <label style={s.label}>
              Vitals notes <span style={s.hint}>Optional, up to 255 characters</span>
            </label>
            <textarea
              style={{ ...s.textarea, minHeight: 44 }}
              value={vit.notes}
              onChange={(e) => updateVit('notes', e.target.value)}
              disabled={vitalsLocked}
            />



            {vitalsMsg && (
              <div style={{ ...s.sectionHint, color: '#991b1b', marginTop: 8 }}>{vitalsMsg}</div>
            )}
          </div>



          {/* 5. Orders */}
          <div style={s.section}>
            <div style={s.sectionHead}>
              <div style={s.stepNum}>5</div>
              <div>
                <h3 style={s.sectionTitle}>Orders</h3>
                <p style={s.sectionHint}>
                  Search the price list, add items, then confirm. Charges are saved with the admission.
                </p>
              </div>
            </div>



            {pricesError && <div style={s.error}>Price list could not load: {pricesError}</div>}
            {loadingPrices && <div style={s.sectionHint}>Loading price list…</div>}



            <div style={s.tabs}>
              {ORDER_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  style={s.tab(orderTab === t.key)}
                  onClick={() => setOrderTab(t.key)}
                >
                  {t.label} ({countFor(t.key)})
                </button>
              ))}
            </div>



            {orderTab !== 'ALL' && orderTab !== 'TEST' && (
              <AddOrderBar
                key={orderTab}
                type={orderTab}
                items={itemsByType[orderTab] || []}
                onAdd={addLine}
                disabled={ordersDisabled}
              />
            )}



            {orderTab === 'TEST' && (
              <div style={{ marginBottom: 12 }}>
                {itemsByType.TEST.length === 0 && !loadingPrices && (
                  <div style={s.sectionHint}>No tests in the price list.</div>
                )}
                <div style={s.testGrid}>
                  {itemsByType.TEST.map((t) => {
                    const on = selectedTests.includes(t.itemName);
                    return (
                      <label key={t.id} style={s.testItem(on)}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggleTest(t.itemName)}
                          disabled={ordersDisabled}
                        />
                        <span style={{ flex: 1 }}>{t.itemName}</span>
                        <span style={{ color: C.muted, fontSize: 12, whiteSpace: 'nowrap' }}>
                          {money(t.unitPrice)}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>
                  {selectedTests.length} test(s) selected. Each one creates a pending lab report.
                </div>
              </div>
            )}



            {orderTab !== 'TEST' && (
              <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
                {tabRows.length === 0 && (
                  <div style={s.emptyRows}>Nothing added in this tab yet.</div>
                )}
                {tabRows.map((r) => (
                  <div key={`${r.type}-${r.key}`} style={s.orderRow}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div>
                        <span style={s.typePill}>{TYPE_LABEL[r.type] || r.type}</span>
                        <span style={s.orderName}>{r.name}</span>
                      </div>
                      {r.detail && <div style={s.orderDetail}>{r.detail}</div>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {r.total == null ? '—' : money(r.total)}
                      </span>
                      <button
                        type="button"
                        style={s.removeBtn}
                        onClick={() => removeRow(r)}
                        disabled={submitting || !!admitted}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                {tabRows.length > 0 && (
                  <div style={s.listTotal}>
                    <span>{orderTab === 'ALL' ? 'Orders total (estimate)' : 'Subtotal (estimate)'}</span>
                    <span>{money(tabTotal)}</span>
                  </div>
                )}
              </div>
            )}



            <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>
              Totals are estimates from the price list. The server prices each item when you confirm.
            </div>
          </div>



          {/* Notice */}
          <div style={s.note}>
            No payment is taken at admission. Admitting also saves this consultation and closes
            token {tokenNumber || '—'}. The admission and consultation are saved together, or nothing is saved.
          </div>



          {formError && <div style={s.error}>{formError}</div>}
        </div>



        <div style={s.footer}>
          <div style={s.footerLeft}>
            {admitted ? (
              <span style={s.readyText}>
                Admitted to {admitted.bedNumber || 'the bed'}. Do not admit again.
              </span>
            ) : missing.length > 0 ? (
              <>
                <span style={{ fontSize: 12, color: C.muted, marginRight: 4 }}>Still needed:</span>
                {missing.map((m) => (
                  <span key={m} style={s.chip}>{m}</span>
                ))}
              </>
            ) : (
              <span style={s.readyText}>All required items are filled. Ready to admit.</span>
            )}
          </div>



          <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
            {admitted ? (
              <button type="button" style={s.btnPrimary(true)} onClick={closePanel}>
                Close
              </button>
            ) : (
              <>
                <button type="button" style={s.btnGhost} onClick={closePanel} disabled={submitting}>
                  Cancel
                </button>
                <button
                  type="button"
                  style={s.btnPrimary(canConfirm)}
                  onClick={handleConfirm}
                  disabled={!canConfirm}
                >
                  {submitting ? 'Admitting…' : 'Confirm Admission'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
