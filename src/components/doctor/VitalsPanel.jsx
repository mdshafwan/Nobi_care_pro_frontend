import React, { useState, useEffect } from 'react';
import { HeartPulse, Save, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { clinicalService } from '../../services/api';

const EMPTY_FORM = {
  systolic: '',
  diastolic: '',
  pulse: '',
  spo2: '',
  bloodSugar: '',
  bloodSugarType: '',
  temperature: '',
  notes: ''
};

const LIMITS = {
  systolic: [50, 300],
  diastolic: [30, 200],
  pulse: [20, 250],
  spo2: [50, 100],
  bloodSugar: [20, 600],
  temperature: [86, 113]
};

const FIELDS = [
  { key: 'systolic', label: 'Systolic (mmHg)', step: 1, placeholder: 'e.g. 120' },
  { key: 'diastolic', label: 'Diastolic (mmHg)', step: 1, placeholder: 'e.g. 80' },
  { key: 'pulse', label: 'Pulse (bpm)', step: 1, placeholder: 'e.g. 74' },
  { key: 'spo2', label: 'SpO2 (%)', step: 1, placeholder: 'e.g. 98' },
  { key: 'temperature', label: 'Temperature (°F)', step: 'any', placeholder: 'e.g. 98.6' },
  { key: 'bloodSugar', label: 'Blood sugar (mg/dL)', step: 'any', placeholder: 'e.g. 110' }
];

const SUCCESS_MS = 4000;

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

// Blank -> null. Junk -> NaN.
const toNum = (raw) => {
  if (raw === '' || raw === null || raw === undefined) return null;
  return Number(raw);
};

const rangeError = (label, raw, [min, max], integer) => {
  const n = toNum(raw);
  if (n === null) return '';
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
    return `${label} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}.`;
  }
  return '';
};

export function vitalsProblem(v) {
  const sys = toNum(v.systolic);
  const dia = toNum(v.diastolic);
  if (sys === null || dia === null) return 'Blood pressure needs both systolic and diastolic.';

  const checks = [
    rangeError('Systolic', v.systolic, LIMITS.systolic, true),
    rangeError('Diastolic', v.diastolic, LIMITS.diastolic, true),
    rangeError('Pulse', v.pulse, LIMITS.pulse, true),
    rangeError('SpO2', v.spo2, LIMITS.spo2, true),
    rangeError('Temperature', v.temperature, LIMITS.temperature, false),
    rangeError('Blood sugar', v.bloodSugar, LIMITS.bloodSugar, false)
  ];
  const firstRangeProblem = checks.find(Boolean);
  if (firstRangeProblem) return firstRangeProblem;

  const sugar = toNum(v.bloodSugar);
  if (sugar !== null && v.bloodSugarType !== 'FASTING' && v.bloodSugarType !== 'RANDOM') {
    return 'Blood sugar must be marked fasting or random.';
  }
  if (sugar === null && v.bloodSugarType) {
    return 'Blood sugar type needs a blood sugar value.';
  }
  if (v.notes.trim().length > 255) {
    return 'Vitals notes can be up to 255 characters.';
  }
  return '';
}

export function buildVitalsPayload(v, mrn, admissionId) {
  const sugar = toNum(v.bloodSugar);
  return {
    patient_mrn: mrn,
    admission_id: admissionId || null,
    systolic: toNum(v.systolic),
    diastolic: toNum(v.diastolic),
    heart_rate: toNum(v.pulse),
    spo2: toNum(v.spo2),
    blood_sugar: sugar,
    blood_sugar_type: sugar === null ? null : v.bloodSugarType,
    temperature: toNum(v.temperature),
    notes: v.notes.trim() || null
  };
}

const normalizeVital = (v, index = 0) => ({
  id: v.id ?? `vital-${index}`,
  recordedAt: v.recordedAt ?? v.recorded_at ?? '',
  admissionId: v.admissionId ?? v.admission_id ?? null,
  systolic: v.systolic ?? null,
  diastolic: v.diastolic ?? null,
  heartRate: v.heartRate ?? v.heart_rate ?? v.pulse ?? null,
  spo2: v.spo2 ?? v.SpO2 ?? null,
  bloodSugar: v.bloodSugar ?? v.blood_sugar ?? null,
  bloodSugarType: v.bloodSugarType ?? v.blood_sugar_type ?? null,
  temperature: v.temperature ?? null,
  notes: v.notes ?? ''
});

const formatDateTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const fmt = (value, unit) => {
  if (value === null || value === undefined || value === '') return '-';
  return unit ? `${value} ${unit}` : `${value}`;
};

export default function VitalsPanel({ mrn, admissionId = '', admissionLabel = '', locked = false, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [readings, setReadings] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const busy = saving || locked;

  // Load history for this patient
  useEffect(() => {
    if (!mrn) {
      setReadings([]);
      return undefined;
    }
    let alive = true;
    (async () => {
      setHistoryLoading(true);
      setHistoryError('');
      try {
        const data = await clinicalService.getPatientVitals(mrn);
        if (!alive) return;
        const list = Array.isArray(data) ? data : data?.value || [];
        setReadings(list.map(normalizeVital));
      } catch (err) {
        if (!alive) return;
        setReadings([]);
        setHistoryError(getErrorMessage(err));
      } finally {
        if (alive) setHistoryLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [mrn, refreshKey]);

  // Auto-hide success message
  useEffect(() => {
    if (!success) return undefined;
    const timer = setTimeout(() => setSuccess(''), SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [success]);

  const setField = (key) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    if (busy) return;
    setFormError('');
    setSuccess('');

    const problem = vitalsProblem(form);
    if (problem) {
      setFormError(problem);
      return;
    }

    setSaving(true);
    try {
      await clinicalService.logPatientVitals(buildVitalsPayload(form, mrn, admissionId));
      setForm(EMPTY_FORM);
      setSuccess('Vitals saved.');
      setRefreshKey((k) => k + 1);
      if (onSaved) onSaved();
    } catch (err) {
      setFormError(`Vitals not saved. ${getErrorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
          <HeartPulse className="w-4 h-4 text-rose-600" />
          <span>Vitals</span>
        </h3>
        <span
          className={`px-3 py-1 rounded-full text-xs font-semibold border ${
            admissionId
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {admissionId
            ? `Ward reading${admissionLabel ? ` · ${admissionLabel}` : ''}`
            : 'OPD reading (not admitted)'}
        </span>
      </div>

      {locked && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          This token is completed. Vitals are read-only.
        </div>
      )}

      {/* Entry */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              {f.label}
            </label>
            <input
              type="number"
              step={f.step}
              value={form[f.key]}
              placeholder={f.placeholder}
              onChange={setField(f.key)}
              disabled={busy}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50"
            />
          </div>
        ))}
        <div>
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
            Blood sugar type
          </label>
          <select
            value={form.bloodSugarType}
            onChange={setField('bloodSugarType')}
            disabled={busy}
            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50"
          >
            <option value="">Select</option>
            <option value="FASTING">Fasting</option>
            <option value="RANDOM">Random</option>
          </select>
        </div>
      </div>

      <div>
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
          Vitals notes (optional, up to 255 characters)
        </label>
        <textarea
          rows={2}
          maxLength={255}
          value={form.notes}
          placeholder="e.g. Patient anxious during measurement, recheck in 30 min"
          onChange={setField('notes')}
          disabled={busy}
          className="w-full p-3 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 disabled:bg-slate-50"
        />
      </div>

      {formError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 shadow-sm"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving vitals...' : 'Save vitals'}</span>
        </button>
      </div>

      {/* History */}
      <div className="space-y-2 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
            Recent readings ({readings.length})
          </span>
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={historyLoading || !mrn}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${historyLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {historyError ? (
          <p className="text-xs text-rose-700">Could not load vitals history. {historyError}</p>
        ) : historyLoading && readings.length === 0 ? (
          <p className="text-xs text-slate-400">Loading vitals...</p>
        ) : readings.length === 0 ? (
          <p className="text-xs text-slate-400">No vitals recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {readings.map((r) => (
              <div key={r.id} className="p-3 rounded-xl bg-slate-50/60 border border-slate-200/80 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 tabular-nums">{formatDateTime(r.recordedAt)}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      r.admissionId
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {r.admissionId ? 'Ward' : 'OPD'}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                  <span>
                    BP{' '}
                    {r.systolic != null && r.diastolic != null ? `${r.systolic}/${r.diastolic} mmHg` : '-'}
                  </span>
                  <span>Pulse {fmt(r.heartRate, 'bpm')}</span>
                  <span>SpO2 {fmt(r.spo2, '%')}</span>
                  <span>Temp {fmt(r.temperature, '°F')}</span>
                  <span>
                    Sugar{' '}
                    {r.bloodSugar == null
                      ? '-'
                      : `${r.bloodSugar} mg/dL${r.bloodSugarType ? ` (${r.bloodSugarType})` : ''}`}
                  </span>
                </div>
                {r.notes && <div className="mt-1.5 text-[11px] text-slate-500">{r.notes}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}