import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import apiClient, {
  opsService,
  paymentMasterService,
  wardMasterService,
  priceMasterService,
  clinicalMasterService,
  customBillingService,
  admissionAdvanceService,
  adminUserService,
} from '../../services/api';
import {
  Building2,
  CreditCard,
  Plus,
  Trash2,
  Bed,
  Layers,
  CheckCircle2,
  X,
  TrendingUp,
  Search,
  RefreshCw,
  Pencil,
  Power,
  PowerOff,
  Lock,
  AlertCircle,
  Pill,
  Stethoscope,
  Key,
  Globe,
  Receipt,
} from 'lucide-react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
// Ledger rows that count as money in or out on this page.
// Legacy "OPD Consultation Fee" rows are ignored, same as billing.
// Return Refund rows are negative cash, so they reduce the net total.
// Manual entries are included: Manual Income adds, Manual Expense is stored negative and reduces the total.
const BILLING_LEDGER_TYPES = [
  'Admission Deposit',
  'Deposit Refund',
  'Bill Settlement',
  'Return Refund',
  'Manual Income',
  'Manual Expense',
];
// Bed types already used in the database. Also offered when adding a bed.
const DEFAULT_BED_TYPES = [
  'General Bed',
  'Semi-Private Bed',
  'Deluxe Electric',
  'Critical Care Bed',
  'Emergency Stretcher',
];
const METHOD_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;
// Same format the backend accepts: one letter, two characters, optional dot and up to four more.
const ICD10_PATTERN = /^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const PRICE_TYPE_LABELS = {
  MEDICINE: 'Medicine',
  INJECTION: 'Injection',
  IV_FLUID: 'IV Fluid',
  TEST: 'Test',
};
// Admin can add these. Tests are fixed by the system.
const PRICE_CREATABLE_TYPES = ['MEDICINE', 'INJECTION', 'IV_FLUID'];
const PRICE_FILTERS = ['ALL', 'MEDICINE', 'INJECTION', 'IV_FLUID', 'TEST'];
// One AI key per chat role. The key itself is never shown again after saving.
const AI_ROLES = [
  { key: 'receptionist', label: 'Receptionist Chat' },
  { key: 'doctor', label: 'Doctor Chat' },
  { key: 'patient', label: 'Patient Chat' },
];
const CUSTOM_FILTERS = ['ALL', 'ON', 'OFF'];
const INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-red-600 font-semibold disabled:opacity-60';
const LABEL_CLASS = 'font-bold text-slate-700 block mb-1';
const ICON_BUTTON_CLASS =
  'text-slate-400 hover:text-slate-900 transition p-1 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';
const MODAL_TITLES = {
  add_method: 'Add Payment Method',
  edit_method: 'Edit Payment Method',
  add_type: 'Add Payment Type',
  edit_type: 'Rename Payment Type',
  add_ward: 'Add Ward',
  rename_ward: 'Rename Ward',
  add_bed: 'Add Bed',
  edit_bed: 'Edit Bed',
  add_price: 'Add Price Item',
  edit_price: 'Edit Price Item',
  add_disease: 'Add Disease',
  edit_disease: 'Edit Disease',
  add_symptom: 'Add Symptom',
  edit_symptom: 'Edit Symptom',
  add_custom: 'Add Custom Billing Item',
  edit_custom: 'Edit Custom Billing Item',
};
const MODAL_SUBMIT_LABELS = {
  add_method: 'Save Method',
  edit_method: 'Save Changes',
  add_type: 'Save Type',
  edit_type: 'Save Name',
  add_ward: 'Create Ward',
  rename_ward: 'Save Name',
  add_bed: 'Add Bed',
  edit_bed: 'Save Bed',
  add_price: 'Add Item',
  edit_price: 'Save Changes',
  add_disease: 'Add Disease',
  edit_disease: 'Save Changes',
  add_symptom: 'Add Symptom',
  edit_symptom: 'Save Changes',
  add_custom: 'Add Item',
  edit_custom: 'Save Changes',
};
const formatINR = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const formatDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};
const isOccupiedStatus = (status) => String(status || '').toUpperCase() === 'OCCUPIED';
const nextSortOrder = (items) => {
  const top = items.length ? Math.max(...items.map((i) => Number(i.sortOrder) || 0)) : 0;
  return Math.min(9999, top + 10);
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
// Price must be a number from 0 to 999999.99, with at most 2 decimals. Returns null if invalid.
const parsePrice = (value) => {
  const text = String(value ?? '').trim();
  if (text === '') return null;
  const num = Number(text);
  if (!Number.isFinite(num) || num < 0 || num > 999999.99) return null;
  return Math.round(num * 100) / 100;
};
const normalizeIcd = (value) => String(value || '').trim().toUpperCase();
const cleanDisplayName = (value) => String(value || '').trim().replace(/\s+/g, ' ');
const matchesQuery = (query, values) =>
  !query || values.some((v) => v && String(v).toLowerCase().includes(query));
function StatusBadge({ active }) {
  return (
    <span
      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
        active
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-slate-100 text-slate-500 border-slate-200'
      }`}
    >
      {active ? 'Active' : 'Off'}
    </span>
  );
}
// Finance tab: one admission advance amount. Zero turns it off.
// Applies to admissions made from now on. Existing admissions keep the advance they were given.
function AdmissionAdvanceCard({ triggerToast }) {
  const [savedAmount, setSavedAmount] = useState(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const loadAdvance = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await admissionAdvanceService.getAdmissionAdvance();
      const amount = Number(data?.amount ?? 0);
      setSavedAmount(amount);
      setInput(String(amount));
    } catch (err) {
      setError(errorText(err, 'Could not load the admission advance.'));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    loadAdvance();
  }, [loadAdvance]);
  const handleSave = async (e) => {
    e.preventDefault();
    const amount = parsePrice(input);
    if (amount === null) {
      setError('Enter an amount from 0 to 999,999.99. Nothing was changed.');
      return;
    }
    if (amount === savedAmount) {
      setError('');
      triggerToast('No change to save.', 'info');
      return;
    }
    const question =
      amount === 0
        ? 'Turn off the admission advance? New admissions will not ask for an advance.'
        : `Set the admission advance to ${formatINR(amount)}? It applies to admissions made from now on.`;
    if (!window.confirm(question)) return;
    setIsSaving(true);
    setError('');
    try {
      await admissionAdvanceService.setAdmissionAdvance(amount);
      triggerToast(
        amount === 0
          ? 'Admission advance turned off.'
          : `Admission advance set to ${formatINR(amount)}.`,
        'success'
      );
      await loadAdvance();
    } catch (err) {
      const msg = errorText(err, 'Could not save the advance. Nothing was changed.');
      setError(msg);
      triggerToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };
  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-600" />
            Admission Advance
          </h3>
          <p className="text-xs text-slate-400 font-medium mt-0.5">
            The deposit taken when a patient is admitted. Applies to admissions made from now on.
            Existing admissions keep the advance they were given. Zero turns it off.
          </p>
          <p className="text-xs text-slate-700 font-bold mt-2 tabular-nums">
            {isLoading
              ? 'Loading current amount...'
              : savedAmount === null
              ? 'Current amount not available.'
              : savedAmount === 0
              ? 'Current amount: Off (no advance)'
              : `Current amount: ${formatINR(savedAmount)}`}
          </p>
        </div>
        <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
          <div className="w-full sm:w-56">
            <label className={LABEL_CLASS}>Advance Amount (₹)</label>
            <input
              type="number"
              min="0"
              max="999999.99"
              step="1"
              value={input}
              disabled={isSaving || isLoading}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g., 2000"
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap shadow-sm disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save Advance'}
            </button>
          </div>
        </form>
      </div>
      {error && (
        <div className="mt-4 flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
// Finance tab: OPD fee for each active doctor. Intake reads this fee when it issues a token.
// A doctor with no fee cannot be booked at intake until one is set. Zero is refused.
// Changes apply to tokens issued from now on. Existing tokens keep the fee they were issued with.
function DoctorFeesCard({ triggerToast }) {
  const [doctors, setDoctors] = useState([]);
  const [inputs, setInputs] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const loadDoctors = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await adminUserService.getAccounts();
      const active = (Array.isArray(data) ? data : [])
        .filter((u) => u.role === 'doctor' && u.isActive)
        .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
      setDoctors(active);
      const next = {};
      active.forEach((d) => {
        next[d.id] = d.opdFee === null || d.opdFee === undefined ? '' : String(d.opdFee);
      });
      setInputs(next);
    } catch (err) {
      setLoadError(errorText(err, 'Could not load the doctors.'));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    loadDoctors();
  }, [loadDoctors]);
  const saveFee = async (doctor) => {
    const fee = parsePrice(inputs[doctor.id]);
    if (fee === null || fee <= 0) {
      setRowErrors((prev) => ({
        ...prev,
        [doctor.id]: 'Enter a fee above ₹0, up to 999,999.99. Nothing was changed.',
      }));
      return;
    }
    const current =
      doctor.opdFee === null || doctor.opdFee === undefined
        ? null
        : Math.round(Number(doctor.opdFee) * 100) / 100;
    if (fee === current) {
      setRowErrors((prev) => ({ ...prev, [doctor.id]: '' }));
      triggerToast('No change to save.', 'info');
      return;
    }
    if (
      !window.confirm(
        `Set ${doctor.fullName}'s OPD fee to ${formatINR(fee)}? Tokens issued from now on will use it.`
      )
    ) {
      return;
    }
    setSavingId(doctor.id);
    setRowErrors((prev) => ({ ...prev, [doctor.id]: '' }));
    try {
      await adminUserService.setDoctorOpdFee(doctor.id, fee);
      triggerToast(`${doctor.fullName}'s OPD fee set to ${formatINR(fee)}.`, 'success');
      await loadDoctors();
    } catch (err) {
      const msg = errorText(err, 'Could not save the fee. Nothing was changed.');
      setRowErrors((prev) => ({ ...prev, [doctor.id]: msg }));
      triggerToast(msg, 'error');
    } finally {
      setSavingId(null);
    }
  };
  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
      <div className="mb-4">
        <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
          <Stethoscope className="w-4 h-4 text-blue-600" />
          Doctor OPD Fees
        </h3>
        <p className="text-xs text-slate-400 font-medium mt-0.5">
          The consultation fee for each active doctor. Intake uses this fee when it issues a token.
          The fee is collected at billing after the consultation.
        </p>
        <p className="text-xs text-slate-500 font-semibold mt-1">
          A doctor with no fee cannot be booked at intake until one is set.
        </p>
      </div>
      {loadError && (
        <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}
      {isLoading ? (
        <div className="h-20 flex items-center justify-center text-xs text-slate-400 font-medium">
          Loading doctors...
        </div>
      ) : doctors.length === 0 ? (
        <div className="h-20 flex items-center justify-center text-xs text-slate-400 font-medium text-center">
          No active doctors yet. Add a doctor on the Hospital Analytics page first.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px]">
              <tr>
                <th className="p-3 pl-4">Doctor</th>
                <th className="p-3">Specialty</th>
                <th className="p-3">Current Fee</th>
                <th className="p-3">New Fee (₹)</th>
                <th className="p-3 text-right pr-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {doctors.map((d) => (
                <React.Fragment key={d.id}>
                  <tr className="hover:bg-slate-50 transition">
                    <td className="p-3 pl-4">
                      <div className="font-bold text-slate-900">{d.fullName}</div>
                      <div className="text-[10px] text-slate-400 font-medium">{d.staffOrMrnId}</div>
                    </td>
                    <td className="p-3 text-slate-600">{d.department || '—'}</td>
                    <td className="p-3 font-bold tabular-nums">
                      {d.opdFee === null || d.opdFee === undefined ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          Not set
                        </span>
                      ) : (
                        <span className="text-slate-900">{formatINR(d.opdFee)}</span>
                      )}
                    </td>
                    <td className="p-3">
                      <input
                        type="number"
                        min="0"
                        max="999999.99"
                        step="0.01"
                        value={inputs[d.id] ?? ''}
                        disabled={savingId !== null}
                        onChange={(e) =>
                          setInputs((prev) => ({ ...prev, [d.id]: e.target.value }))
                        }
                        placeholder="e.g., 500"
                        className={`${INPUT_CLASS} tabular-nums w-32`}
                      />
                    </td>
                    <td className="p-3 text-right pr-4">
                      <button
                        onClick={() => saveFee(d)}
                        disabled={savingId !== null}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap shadow-sm disabled:opacity-50"
                      >
                        {savingId === d.id ? 'Saving...' : 'Save Fee'}
                      </button>
                    </td>
                  </tr>
                  {rowErrors[d.id] && (
                    <tr>
                      <td colSpan={5} className="px-4 pb-3">
                        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <span>{rowErrors[d.id]}</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
// Backend contract:
//   GET   /api/ops/ai-settings                 -> { baseUrl, keys: [{ role, isSet, last4, isActive, updatedAt }] }
//   PUT   /api/ops/ai-settings/base-url        body { baseUrl }
//   PUT   /api/ops/ai-keys/{role}              body { apiKey }   (role: receptionist | doctor | patient)
//   PATCH /api/ops/ai-keys/{role}              body { isActive }
function AiKeysPanel({ triggerToast }) {
  const [keys, setKeys] = useState([]);
  const [baseUrl, setBaseUrl] = useState('');
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const [keyInputs, setKeyInputs] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const setRowError = (role, msg) => setRowErrors((prev) => ({ ...prev, [role]: msg }));
  const loadSettings = useCallback(async ({ syncUrlInput = false } = {}) => {
    setIsLoading(true);
    setLoadError('');
    try {
      const res = await apiClient.get('/api/ops/ai-settings');
      const data = res.data || {};
      setBaseUrl(data.baseUrl || '');
      if (syncUrlInput) setBaseUrlInput(data.baseUrl || '');
      setKeys(Array.isArray(data.keys) ? data.keys : []);
    } catch (err) {
      setLoadError(errorText(err, 'Could not load AI settings.'));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    loadSettings({ syncUrlInput: true });
  }, [loadSettings]);
  const keyFor = (role) =>
    keys.find((k) => k.role === role) || {
      role,
      isSet: false,
      last4: '',
      isActive: false,
      updatedAt: null,
    };
  const saveBaseUrl = async (e) => {
    e.preventDefault();
    const text = baseUrlInput.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/\S+$/i.test(text)) {
      setUrlError('Enter a full address starting with https://. Nothing was changed.');
      return;
    }
    setIsSaving(true);
    setUrlError('');
    try {
      await apiClient.put('/api/ops/ai-settings/base-url', { baseUrl: text });
      triggerToast('AI service address saved.', 'success');
      await loadSettings({ syncUrlInput: true });
    } catch (err) {
      const msg = errorText(err, 'Could not save the address. Nothing was changed.');
      setUrlError(msg);
      triggerToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };
  const saveKey = async (role, label) => {
    const text = (keyInputs[role] || '').trim();
    if (!text) {
      setRowError(role, 'Paste the key first. Nothing was changed.');
      return;
    }
    if (/\s/.test(text)) {
      setRowError(role, 'A key cannot have spaces. Nothing was changed.');
      return;
    }
    setIsSaving(true);
    setRowError(role, '');
    try {
      await apiClient.put(`/api/ops/ai-keys/${role}`, { apiKey: text });
      setKeyInputs((prev) => ({ ...prev, [role]: '' }));
      triggerToast(`${label} key saved. Only the last 4 characters show now.`, 'success');
      await loadSettings();
    } catch (err) {
      const msg = errorText(err, 'Could not save the key. Nothing was changed.');
      setRowError(role, msg);
      triggerToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };
  const toggleKey = async (k, label) => {
    const question = k.isActive
      ? `Turn off the ${label} key? Chat for this role will stop until you turn it on.`
      : `Turn on the ${label} key?`;
    if (!window.confirm(question)) return;
    setIsSaving(true);
    setRowError(k.role, '');
    try {
      await apiClient.patch(`/api/ops/ai-keys/${k.role}`, { isActive: !k.isActive });
      triggerToast(`${label} key ${k.isActive ? 'turned off' : 'turned on'}.`, 'success');
      await loadSettings();
    } catch (err) {
      const msg = errorText(err, 'Could not change the key. Nothing was changed.');
      setRowError(k.role, msg);
      triggerToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
        <h3 className="text-base font-extrabold text-slate-900">V. AI Keys</h3>
        <p className="text-xs text-slate-400 font-medium">
          One key per chat role. Keys are stored on the server, encrypted. After saving, only the last
          4 characters show. The browser never gets a key back.
        </p>
        <p className="text-xs text-slate-500 font-semibold mt-1">
          Each role's chat uses its own key, so usage can be checked and a key can be replaced without
          touching the others.
        </p>
      </div>
      {loadError && (
        <div className="flex items-start gap-2 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}
      {/* AI service address */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Globe className="w-4 h-4 text-blue-600" />
          <h4 className="text-sm font-extrabold text-slate-900">AI Service Address</h4>
        </div>
        <p className="text-xs text-slate-400 font-medium mb-4">
          The Groq address the chat calls. Usually https://api.groq.com/openai/v1.
          {baseUrl ? ` Currently: ${baseUrl}` : ' Not set yet.'}
        </p>
        <form onSubmit={saveBaseUrl} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={baseUrlInput}
            disabled={isSaving || isLoading}
            onChange={(e) => setBaseUrlInput(e.target.value)}
            placeholder="https://api.groq.com/openai/v1"
            className={INPUT_CLASS}
          />
          <button
            type="submit"
            disabled={isSaving || isLoading}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            Save Address
          </button>
        </form>
        {urlError && (
          <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{urlError}</span>
          </div>
        )}
      </div>
      {/* One card per role */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {AI_ROLES.map(({ key: role, label }) => {
          const k = keyFor(role);
          const rowError = rowErrors[role];
          const inputValue = keyInputs[role] || '';
          let badge;
          if (!k.isSet) {
            badge = { text: 'Not set', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
          } else if (k.isActive) {
            badge = { text: 'On', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
          } else {
            badge = { text: 'Off', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
          }
          return (
            <div
              key={role}
              className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">{label}</div>
                    <div className="text-[11px] text-slate-400 font-semibold capitalize">{role}</div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${badge.cls}`}
                >
                  {badge.text}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                {k.isSet ? (
                  <>
                    <div className="font-bold text-slate-800 tabular-nums">...{k.last4}</div>
                    {k.updatedAt && (
                      <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                        Last saved {formatDateTime(k.updatedAt)}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-slate-400 font-medium">No key saved for this role yet.</div>
                )}
              </div>
              <div>
                <label className={LABEL_CLASS}>{k.isSet ? 'Replace key' : 'New key'}</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={inputValue}
                  disabled={isSaving}
                  onChange={(e) => setKeyInputs((prev) => ({ ...prev, [role]: e.target.value }))}
                  placeholder={k.isSet ? 'Paste new key to replace' : 'Paste key from Groq'}
                  className={`${INPUT_CLASS} text-xs`}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => saveKey(role, label)}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {k.isSet ? 'Replace Key' : 'Save Key'}
                </button>
                {k.isSet && (
                  <button
                    onClick={() => toggleKey(k, label)}
                    disabled={isSaving}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {k.isActive ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                    {k.isActive ? 'Turn Off' : 'Turn On'}
                  </button>
                )}
              </div>
              {rowError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{rowError}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export default function AdminMastersPage() {
  const { user } = useAuth();
  const toastCtx = useToast?.();
  const triggerToast = (msg, type = 'info', title = 'Master Control') => {
    if (toastCtx?.addToast) {
      toastCtx.addToast({ type, title, message: msg });
    } else if (toastCtx?.showToast) {
      toastCtx.showToast(msg, type);
    } else {
      console.log(`[Toast ${type}]: ${msg}`);
    }
  };
  const adminName = user?.name || user?.username || 'Admin';
  const [activeTab, setActiveTab] = useState('finance'); // 'finance' | 'infrastructure' | 'price' | 'clinical' | 'ai' | 'custom'
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  // Live data from the backend
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [wards, setWards] = useState([]);
  const [ledgerRows, setLedgerRows] = useState([]);
  const [priceItems, setPriceItems] = useState([]);
  const [diseases, setDiseases] = useState([]);
  const [symptoms, setSymptoms] = useState([]);
  const [customItems, setCustomItems] = useState([]);
  // Bed filters
  const [bedSearchQuery, setBedSearchQuery] = useState('');
  const [bedStatusFilter, setBedStatusFilter] = useState('all'); // 'all' | 'occupied' | 'vacant'
  // Price list filters
  const [priceFilter, setPriceFilter] = useState('ALL');
  const [priceSearch, setPriceSearch] = useState('');
  // Diseases & symptoms search
  const [clinicalSearch, setClinicalSearch] = useState('');
  // Custom billing filters
  const [customSearch, setCustomSearch] = useState('');
  const [customStatusFilter, setCustomStatusFilter] = useState('ALL');
  // Modal: { type, target } or null. form holds the open modal's fields.
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const incomeChartRef = useRef(null);
  const incomeChartInstance = useRef(null);
  // ---------- Load everything from the backend ----------
  const loadMasters = useCallback(async () => {
    setIsLoading(true);
    const [methodsRes, wardsRes, ledgerRes, priceRes, diseaseRes, symptomRes, customRes] =
      await Promise.allSettled([
        paymentMasterService.getPaymentMasters(),
        wardMasterService.getWardMasters(),
        opsService.getFinancialLedger(),
        priceMasterService.getPriceMasters(),
        clinicalMasterService.getDiseaseMasters(),
        clinicalMasterService.getSymptomMasters(),
        customBillingService.getCustomItems(),
      ]);
    const failures = [];
    const take = (res, setter, label) => {
      if (res.status === 'fulfilled') {
        setter(Array.isArray(res.value) ? res.value : []);
      } else {
        failures.push(`${label}: ${errorText(res.reason, 'could not load.')}`);
      }
    };
    take(methodsRes, setPaymentMethods, 'Payment methods');
    take(wardsRes, setWards, 'Wards and beds');
    take(ledgerRes, setLedgerRows, 'Ledger');
    take(priceRes, setPriceItems, 'Price list');
    take(diseaseRes, setDiseases, 'Diseases');
    take(symptomRes, setSymptoms, 'Symptoms');
    take(customRes, setCustomItems, 'Custom billing');
    setPageError(failures.join(' '));
    setIsLoading(false);
  }, []);
  useEffect(() => {
    loadMasters();
  }, [loadMasters]);
  // ---------- Derived data ----------
  // Flat list of payment types, each with its method's code and label
  const allTypes = useMemo(
    () =>
      paymentMethods.flatMap((m) =>
        (m.types || []).map((t) => ({ ...t, methodCode: m.code, methodLabel: m.label }))
      ),
    [paymentMethods]
  );
  // Flat list of beds, each with its ward id and name
  const allBeds = useMemo(
    () =>
      wards.flatMap((w) =>
        (w.beds || []).map((b) => ({ ...b, wardId: w.id, wardName: w.name }))
      ),
    [wards]
  );
  const bedTypeOptions = useMemo(() => {
    const seen = new Set(DEFAULT_BED_TYPES);
    allBeds.forEach((b) => {
      if (b.bedType) seen.add(b.bedType);
    });
    return [...seen];
  }, [allBeds]);
  const totalBeds = allBeds.length;
  const occupiedBeds = allBeds.filter((b) => isOccupiedStatus(b.status)).length;
  const vacantBeds = totalBeds - occupiedBeds;
  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
  const filteredBeds = useMemo(() => {
    const query = bedSearchQuery.trim().toLowerCase();
    return allBeds.filter((b) => {
      const matches = matchesQuery(query, [
        b.bedNumber,
        b.wardName,
        b.bedType,
        b.assignedPatientName,
        b.assignedPatientMrn,
      ]);
      if (!matches) return false;
      if (bedStatusFilter === 'occupied') return isOccupiedStatus(b.status);
      if (bedStatusFilter === 'vacant') return !isOccupiedStatus(b.status);
      return true;
    });
  }, [allBeds, bedSearchQuery, bedStatusFilter]);
  // Net receipts per method and type, from real ledger rows only
  const incomeRows = useMemo(() => {
    const totals = {};
    ledgerRows.forEach((row) => {
      if (!BILLING_LEDGER_TYPES.includes(row.transactionType)) return;
      const method =
        paymentMethods.find((m) => m.code === row.paymentMethod)?.label ||
        row.paymentMethod ||
        'Unknown';
      const key = row.paymentType ? `${method} · ${row.paymentType}` : method;
      totals[key] = (totals[key] || 0) + (Number(row.amount) || 0);
    });
    return Object.entries(totals)
      .map(([label, total]) => ({ label, total }))
      .sort((a, b) => b.total - a.total);
  }, [ledgerRows, paymentMethods]);
  const netReceipts = incomeRows.reduce((sum, row) => sum + row.total, 0);
  // Price list counts per type, for the filter buttons
  const priceCounts = useMemo(() => {
    const counts = { ALL: priceItems.length, MEDICINE: 0, INJECTION: 0, IV_FLUID: 0, TEST: 0 };
    priceItems.forEach((i) => {
      if (counts[i.itemType] !== undefined) counts[i.itemType] += 1;
    });
    return counts;
  }, [priceItems]);
  const filteredPriceItems = useMemo(() => {
    const query = priceSearch.trim().toLowerCase();
    return priceItems.filter((i) => {
      if (priceFilter !== 'ALL' && i.itemType !== priceFilter) return false;
      return matchesQuery(query, [i.itemName, i.unit, PRICE_TYPE_LABELS[i.itemType]]);
    });
  }, [priceItems, priceFilter, priceSearch]);
  const clinicalQuery = clinicalSearch.trim().toLowerCase();
  const filteredDiseases = useMemo(
    () =>
      diseases.filter((d) =>
        matchesQuery(clinicalQuery, [d.displayName, d.originalName, d.icd10Code])
      ),
    [diseases, clinicalQuery]
  );
  const filteredSymptoms = useMemo(
    () => symptoms.filter((s) => matchesQuery(clinicalQuery, [s.displayName, s.originalName])),
    [symptoms, clinicalQuery]
  );
  // Active diseases with no typed code. These cannot be picked as a diagnosis.
  const diseasesWithoutCode = diseases.filter((d) => d.isActive && !d.icd10Code).length;
  // Custom billing counts and filtered rows
  const customCounts = useMemo(
    () => ({
      ALL: customItems.length,
      ON: customItems.filter((i) => i.isActive).length,
      OFF: customItems.filter((i) => !i.isActive).length,
    }),
    [customItems]
  );
  const filteredCustomItems = useMemo(() => {
    const query = customSearch.trim().toLowerCase();
    return customItems.filter((i) => {
      if (customStatusFilter === 'ON' && !i.isActive) return false;
      if (customStatusFilter === 'OFF' && i.isActive) return false;
      return matchesQuery(query, [i.itemName]);
    });
  }, [customItems, customSearch, customStatusFilter]);
  // ---------- Income chart (real data only) ----------
  useEffect(() => {
    if (incomeChartInstance.current) {
      incomeChartInstance.current.destroy();
      incomeChartInstance.current = null;
    }
    if (activeTab !== 'finance' || !incomeChartRef.current || incomeRows.length === 0) {
      return undefined;
    }
    const ctx = incomeChartRef.current.getContext('2d');
    incomeChartInstance.current = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: incomeRows.map((r) => r.label),
        datasets: [
          {
            label: 'Net receipts (₹)',
            data: incomeRows.map((r) => r.total),
            backgroundColor: '#10b981',
            borderRadius: 6,
            maxBarThickness: 16,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              label: (context) => ` Net: ${formatINR(context.parsed.x)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: '#f1f5f9' },
            ticks: {
              font: { size: 10 },
              callback: (val) => formatINR(val),
            },
          },
          y: {
            grid: { display: false },
            ticks: {
              font: { size: 10, weight: '600' },
              color: '#334155',
            },
          },
        },
      },
    });
    return () => {
      if (incomeChartInstance.current) {
        incomeChartInstance.current.destroy();
        incomeChartInstance.current = null;
      }
    };
  }, [activeTab, incomeRows]);
  // ---------- Modal helpers ----------
  const openModal = (type, target = null, initial = {}) => {
    setModal({ type, target });
    setForm(initial);
    setFormError('');
  };
  const closeModal = () => {
    setModal(null);
    setForm({});
    setFormError('');
  };
  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  // Runs a backend write, shows the result, then reloads everything from the server.
  const runAction = async (action, successMsg, { inModal = false } = {}) => {
    setIsSaving(true);
    setFormError('');
    setPageError('');
    try {
      await action();
      if (inModal) closeModal();
      triggerToast(successMsg, 'success');
      await loadMasters();
      return true;
    } catch (err) {
      const msg = errorText(err, 'Something went wrong. Nothing was changed.');
      if (inModal) {
        setFormError(msg);
      } else {
        setPageError(msg);
      }
      triggerToast(msg, 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };
  // ---------- Modal openers: payment ----------
  const openAddMethod = () =>
    openModal('add_method', null, { code: '', label: '', requiresReference: false, referenceLabel: '' });
  const openEditMethod = (m) =>
    openModal('edit_method', m, {
      label: m.label,
      requiresReference: !!m.requiresReference,
      referenceLabel: m.referenceLabel || '',
    });
  // Starts empty. The user must pick a method, so a type cannot be saved under the wrong one.
  const openAddType = () => openModal('add_type', null, { methodCode: '', label: '' });
  const openEditType = (t) => openModal('edit_type', t, { label: t.label });
  // ---------- Modal openers: wards & beds ----------
  const openAddWard = () => openModal('add_ward', null, { name: '' });
  const openRenameWard = (w) => openModal('rename_ward', w, { name: w.name });
  const openAddBed = () =>
    openModal('add_bed', null, {
      wardId: wards[0]?.id || '',
      bedNumber: '',
      bedType: bedTypeOptions[0] || '',
      dailyRate: '',
    });
  const openEditBed = (b) =>
    openModal('edit_bed', b, {
      wardId: b.wardId,
      bedNumber: b.bedNumber || '',
      bedType: b.bedType || '',
      dailyRate: String(b.dailyRate ?? ''),
    });
  // ---------- Modal openers: price list ----------
  const openAddPrice = () =>
    openModal('add_price', null, { itemType: '', itemName: '', unit: '', unitPrice: '' });
  const openEditPrice = (item) =>
    openModal('edit_price', item, {
      itemType: item.itemType,
      itemName: item.itemName,
      unit: item.unit,
      unitPrice: String(item.unitPrice ?? ''),
    });
  // ---------- Modal openers: diseases & symptoms ----------
  const openAddDisease = () => openModal('add_disease', null, { displayName: '' });
  const openEditDisease = (d) =>
    openModal('edit_disease', d, {
      displayName: d.displayName,
      icd10Code: d.icd10Code || '',
    });
  const openAddSymptom = () => openModal('add_symptom', null, { displayName: '' });
  const openEditSymptom = (s) => openModal('edit_symptom', s, { displayName: s.displayName });
  // ---------- Modal openers: custom billing ----------
  const openAddCustom = () => openModal('add_custom', null, { itemName: '', defaultPrice: '' });
  const openEditCustom = (item) =>
    openModal('edit_custom', item, {
      itemName: item.itemName,
      defaultPrice: String(item.defaultPrice ?? ''),
    });
  // ---------- Activate / deactivate (nothing is deleted) ----------
  const handleToggleMethod = (m) => {
    if (m.code === 'CASH') return; // CASH cannot be turned off
    const question = m.isActive
      ? `Turn off ${m.label}? It will not be offered at the billing desk. Past records stay.`
      : `Turn on ${m.label}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => paymentMasterService.updatePaymentMethod(m.code, { isActive: !m.isActive }),
      `${m.label} ${m.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  const handleToggleType = (t) => {
    const question = t.isActive
      ? `Turn off "${t.label}" under ${t.methodLabel}? Past records stay.`
      : `Turn on "${t.label}" under ${t.methodLabel}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => paymentMasterService.updatePaymentType(t.methodCode, t.id, { isActive: !t.isActive }),
      `${t.label} ${t.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  const handleTogglePrice = (item) => {
    const question = item.isActive
      ? `Turn off ${item.itemName}? It will not be offered for new orders. Past bills stay.`
      : `Turn on ${item.itemName}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => priceMasterService.updatePriceItem(item.id, { isActive: !item.isActive }),
      `${item.itemName} ${item.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  const handleToggleDisease = (d) => {
    const question = d.isActive
      ? `Turn off ${d.displayName}? It cannot be picked for new diagnoses. Saved diagnoses stay.`
      : `Turn on ${d.displayName}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => clinicalMasterService.updateDisease(d.id, { isActive: !d.isActive }),
      `${d.displayName} ${d.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  const handleToggleSymptom = (s) => {
    const question = s.isActive
      ? `Turn off ${s.displayName}? It will not show in new pickers. Saved records stay.`
      : `Turn on ${s.displayName}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => clinicalMasterService.updateSymptom(s.id, { isActive: !s.isActive }),
      `${s.displayName} ${s.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  const handleToggleCustom = (item) => {
    const question = item.isActive
      ? `Turn off ${item.itemName}? It will not be offered on new bills. Lines already on bills stay.`
      : `Turn on ${item.itemName}?`;
    if (!window.confirm(question)) return;
    runAction(
      () => customBillingService.updateCustomItem(item.id, { isActive: !item.isActive }),
      `${item.itemName} ${item.isActive ? 'turned off' : 'turned on'}.`
    );
  };
  // ---------- Wards & beds (delete only) ----------
  const handleDeleteWard = (w) => {
    if (!window.confirm(`Delete ward "${w.name}"? This cannot be undone.`)) return;
    runAction(() => wardMasterService.deleteWard(w.id), `Ward ${w.name} deleted.`);
  };
  const handleDeleteBed = (b) => {
    if (!window.confirm(`Delete bed ${b.bedNumber}? This cannot be undone.`)) return;
    runAction(() => wardMasterService.deleteBed(b.id), `Bed ${b.bedNumber} deleted.`);
  };
  // ---------- Modal submit ----------
  const handleModalSubmit = (e) => {
    e.preventDefault();
    if (!modal) return;
    const { type, target } = modal;
    // Payment method add and edit
    if (type === 'add_method' || type === 'edit_method') {
      const label = (form.label || '').trim();
      const needsReference = !!form.requiresReference;
      const referenceLabel = (form.referenceLabel || '').trim();
      if (!label) {
        setFormError('Enter a method name. Nothing was changed.');
        return;
      }
      if (needsReference && !referenceLabel) {
        setFormError('Enter the reference label, for example "Cheque number". Nothing was changed.');
        return;
      }
      const common = {
        label,
        requiresReference: needsReference,
        referenceLabel: needsReference ? referenceLabel : null,
      };
      if (type === 'add_method') {
        const code = (form.code || '').trim().toUpperCase();
        if (!METHOD_CODE_PATTERN.test(code)) {
          setFormError(
            'Short code must be 2 to 20 capital letters, numbers or underscores, starting with a letter. Nothing was changed.'
          );
          return;
        }
        runAction(
          () =>
            paymentMasterService.createPaymentMethod({
              code,
              ...common,
              isActive: true,
              sortOrder: nextSortOrder(paymentMethods),
            }),
          `Payment method ${label} added.`,
          { inModal: true }
        );
        return;
      }
      runAction(
        () => paymentMasterService.updatePaymentMethod(target.code, common),
        `Payment method ${label} saved.`,
        { inModal: true }
      );
      return;
    }
    // Payment type add and rename
    if (type === 'add_type') {
      const label = (form.label || '').trim();
      if (!form.methodCode) {
        setFormError('Choose a payment method first. Nothing was changed.');
        return;
      }
      if (!label) {
        setFormError('Enter a card or account name. Nothing was changed.');
        return;
      }
      const method = paymentMethods.find((m) => m.code === form.methodCode);
      runAction(
        () =>
          paymentMasterService.createPaymentType(form.methodCode, {
            label,
            sortOrder: nextSortOrder(method?.types || []),
          }),
        `Payment type ${label} added under ${method?.label || form.methodCode}.`,
        { inModal: true }
      );
      return;
    }
    if (type === 'edit_type') {
      const label = (form.label || '').trim();
      if (!label) {
        setFormError('Enter a name. Nothing was changed.');
        return;
      }
      runAction(
        () => paymentMasterService.updatePaymentType(target.methodCode, target.id, { label }),
        `Payment type renamed to ${label}.`,
        { inModal: true }
      );
      return;
    }
    // Ward add and rename
    if (type === 'add_ward' || type === 'rename_ward') {
      const name = (form.name || '').trim();
      if (!name) {
        setFormError('Enter a ward name. Nothing was changed.');
        return;
      }
      if (type === 'add_ward') {
        runAction(() => wardMasterService.createWard(name), `Ward ${name} created.`, {
          inModal: true,
        });
        return;
      }
      runAction(() => wardMasterService.renameWard(target.id, name), `Ward renamed to ${name}.`, {
        inModal: true,
      });
      return;
    }
    // Bed add and edit
    if (type === 'add_bed' || type === 'edit_bed') {
      const bedNumber = (form.bedNumber || '').trim();
      const bedType = (form.bedType || '').trim();
      const rateText = String(form.dailyRate ?? '').trim();
      const dailyRate = Number(rateText);
      if (!form.wardId) {
        setFormError('Choose a ward. Nothing was changed.');
        return;
      }
      if (!bedNumber) {
        setFormError('Enter a bed number. Nothing was changed.');
        return;
      }
      if (!bedType) {
        setFormError('Choose a bed type. Nothing was changed.');
        return;
      }
      if (rateText === '' || Number.isNaN(dailyRate) || dailyRate < 0) {
        setFormError('Enter a daily rate of 0 or more. Nothing was changed.');
        return;
      }
      const body = { wardId: form.wardId, bedNumber, bedType, dailyRate };
      if (type === 'add_bed') {
        runAction(() => wardMasterService.createBed(body), `Bed ${bedNumber} added.`, {
          inModal: true,
        });
        return;
      }
      runAction(() => wardMasterService.updateBed(target.id, body), `Bed ${bedNumber} saved.`, {
        inModal: true,
      });
      return;
    }
    // Price item add and edit
    if (type === 'add_price') {
      const itemType = form.itemType || '';
      const itemName = (form.itemName || '').trim();
      const unit = (form.unit || '').trim();
      const unitPrice = parsePrice(form.unitPrice);
      if (!PRICE_CREATABLE_TYPES.includes(itemType)) {
        setFormError('Choose a type: Medicine, Injection or IV Fluid. Nothing was changed.');
        return;
      }
      if (!itemName) {
        setFormError('Enter a name. Nothing was changed.');
        return;
      }
      if (!unit) {
        setFormError('Enter a unit, for example "per tablet". Nothing was changed.');
        return;
      }
      if (unitPrice === null) {
        setFormError('Enter a price from 0 to 999,999.99. Nothing was changed.');
        return;
      }
      runAction(
        () => priceMasterService.createPriceItem({ itemType, itemName, unit, unitPrice }),
        `${itemName} added to the price list.`,
        { inModal: true }
      );
      return;
    }
    if (type === 'edit_price') {
      const isTest = target.itemType === 'TEST';
      const unitPrice = parsePrice(form.unitPrice);
      if (unitPrice === null) {
        setFormError('Enter a price from 0 to 999,999.99. Nothing was changed.');
        return;
      }
      // Only send fields that changed. Test names and units are never sent.
      const body = {};
      if (!isTest) {
        const itemName = (form.itemName || '').trim();
        const unit = (form.unit || '').trim();
        if (!itemName) {
          setFormError('Enter a name. Nothing was changed.');
          return;
        }
        if (!unit) {
          setFormError('Enter a unit. Nothing was changed.');
          return;
        }
        if (itemName !== target.itemName) body.itemName = itemName;
        if (unit !== target.unit) body.unit = unit;
      }
      if (unitPrice !== Math.round(Number(target.unitPrice) * 100) / 100) {
        body.unitPrice = unitPrice;
      }
      if (Object.keys(body).length === 0) {
        closeModal();
        triggerToast('No changes to save.', 'info');
        return;
      }
      runAction(
        () => priceMasterService.updatePriceItem(target.id, body),
        `${target.itemName} saved.`,
        { inModal: true }
      );
      return;
    }
    // Disease add and edit
    if (type === 'add_disease') {
      const displayName = cleanDisplayName(form.displayName);
      if (!displayName) {
        setFormError('Enter a disease name. Nothing was changed.');
        return;
      }
      runAction(
        () => clinicalMasterService.createDisease({ displayName }),
        `${displayName} added. Type its ICD-10 code before it can be picked.`,
        { inModal: true }
      );
      return;
    }
    if (type === 'edit_disease') {
      const displayName = cleanDisplayName(form.displayName);
      const code = normalizeIcd(form.icd10Code);
      if (!displayName) {
        setFormError('Enter a disease name. Nothing was changed.');
        return;
      }
      const body = {};
      if (displayName !== target.displayName) body.displayName = displayName;
      if (code !== (target.icd10Code || '')) {
        if (code !== '' && !ICD10_PATTERN.test(code)) {
          setFormError('The ICD-10 code must look like A09 or J06.9. Nothing was changed.');
          return;
        }
        body.icd10Code = code; // empty text removes the code
      }
      if (Object.keys(body).length === 0) {
        closeModal();
        triggerToast('No changes to save.', 'info');
        return;
      }
      runAction(
        () => clinicalMasterService.updateDisease(target.id, body),
        `${displayName} saved.`,
        { inModal: true }
      );
      return;
    }
    // Symptom add and edit
    if (type === 'add_symptom') {
      const displayName = cleanDisplayName(form.displayName);
      if (!displayName) {
        setFormError('Enter a symptom name. Nothing was changed.');
        return;
      }
      runAction(
        () => clinicalMasterService.createSymptom({ displayName }),
        `${displayName} added.`,
        { inModal: true }
      );
      return;
    }
    if (type === 'edit_symptom') {
      const displayName = cleanDisplayName(form.displayName);
      if (!displayName) {
        setFormError('Enter a symptom name. Nothing was changed.');
        return;
      }
      if (displayName === target.displayName) {
        closeModal();
        triggerToast('No changes to save.', 'info');
        return;
      }
      runAction(
        () => clinicalMasterService.updateSymptom(target.id, { displayName }),
        `${displayName} saved.`,
        { inModal: true }
      );
      return;
    }
    // Custom billing add and edit
    if (type === 'add_custom' || type === 'edit_custom') {
      const itemName = cleanDisplayName(form.itemName);
      const defaultPrice = parsePrice(form.defaultPrice);
      if (!itemName) {
        setFormError('Enter a name. Nothing was changed.');
        return;
      }
      if (itemName.length > 100) {
        setFormError('The name can be at most 100 characters. Nothing was changed.');
        return;
      }
      if (defaultPrice === null) {
        setFormError('Enter a default price from 0 to 999,999.99. Nothing was changed.');
        return;
      }
      // Names are unique, ignoring case. The item being edited does not count against itself.
      const duplicate = customItems.find(
        (i) =>
          i.itemName.toLowerCase() === itemName.toLowerCase() &&
          (type === 'add_custom' || i.id !== target.id)
      );
      if (duplicate) {
        setFormError(
          `A custom billing item called '${duplicate.itemName}' already exists. Nothing was changed.`
        );
        return;
      }
      if (type === 'add_custom') {
        runAction(
          () => customBillingService.createCustomItem({ itemName, defaultPrice }),
          `${itemName} added to custom billing.`,
          { inModal: true }
        );
        return;
      }
      const body = {};
      if (itemName !== target.itemName) body.itemName = itemName;
      if (defaultPrice !== Math.round(Number(target.defaultPrice) * 100) / 100) {
        body.defaultPrice = defaultPrice;
      }
      if (Object.keys(body).length === 0) {
        closeModal();
        triggerToast('No changes to save.', 'info');
        return;
      }
      runAction(
        () => customBillingService.updateCustomItem(target.id, body),
        `${itemName} saved.`,
        { inModal: true }
      );
    }
  };
  // ---------- Modal fields ----------
  const renderModalFields = () => {
    if (!modal) return null;
    const { type, target } = modal;
    if (type === 'add_method' || type === 'edit_method') {
      const isEdit = type === 'edit_method';
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Short Code</label>
            <input
              type="text"
              value={isEdit ? target.code : form.code || ''}
              disabled={isEdit}
              onChange={(e) => setField('code', e.target.value.toUpperCase())}
              placeholder="e.g., UPI, NEFT"
              className={`${INPUT_CLASS} uppercase`}
            />
            {isEdit && (
              <p className="text-[11px] text-slate-400 mt-1">The code is locked after creation.</p>
            )}
          </div>
          <div>
            <label className={LABEL_CLASS}>Method Name</label>
            <input
              type="text"
              value={form.label || ''}
              onChange={(e) => setField('label', e.target.value)}
              placeholder="e.g., Cheque"
              className={INPUT_CLASS}
            />
          </div>
          <label className="flex items-start gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={!!form.requiresReference}
              onChange={(e) => setField('requiresReference', e.target.checked)}
              className="mt-0.5"
            />
            <span>This method needs a reference, such as a cheque number or transaction ID.</span>
          </label>
          {form.requiresReference && (
            <div>
              <label className={LABEL_CLASS}>Reference Label</label>
              <input
                type="text"
                value={form.referenceLabel || ''}
                onChange={(e) => setField('referenceLabel', e.target.value)}
                placeholder="e.g., Cheque number"
                className={INPUT_CLASS}
              />
            </div>
          )}
        </div>
      );
    }
    if (type === 'add_type') {
      const chosen = paymentMethods.find((m) => m.code === form.methodCode);
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Parent Method</label>
            <select
              value={form.methodCode || ''}
              onChange={(e) => setField('methodCode', e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                Choose method
              </option>
              {paymentMethods.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.label} ({m.code})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              {chosen
                ? `This type will save under ${chosen.label} (${chosen.code}).`
                : 'Pick the method first. It is saved with the type.'}
            </p>
          </div>
          <div>
            <label className={LABEL_CLASS}>Card or Account Name</label>
            <input
              type="text"
              value={form.label || ''}
              onChange={(e) => setField('label', e.target.value)}
              placeholder="e.g., Axis Debit Card"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      );
    }
    if (type === 'edit_type') {
      return (
        <div className="space-y-4 text-xs">
          <p className="text-slate-500 font-medium">
            Under: <span className="font-bold text-slate-800">{target.methodLabel} ({target.methodCode})</span>
          </p>
          <div>
            <label className={LABEL_CLASS}>Name</label>
            <input
              type="text"
              value={form.label || ''}
              onChange={(e) => setField('label', e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>
      );
    }
    if (type === 'add_ward' || type === 'rename_ward') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Ward Name</label>
            <input
              type="text"
              value={form.name || ''}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g., Neurology High Dependency Unit"
              className={INPUT_CLASS}
            />
          </div>
          {type === 'rename_ward' && (
            <p className="text-[11px] text-slate-400">
              Beds in this ward will show the new name. Past admissions keep the old name.
            </p>
          )}
        </div>
      );
    }
    if (type === 'add_bed' || type === 'edit_bed') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Ward</label>
            <select
              value={form.wardId || ''}
              onChange={(e) => setField('wardId', e.target.value)}
              className={INPUT_CLASS}
            >
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLASS}>Bed Number</label>
              <input
                type="text"
                value={form.bedNumber || ''}
                onChange={(e) => setField('bedNumber', e.target.value)}
                placeholder="e.g., Bed 502-A"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Bed Type</label>
              <select
                value={form.bedType || ''}
                onChange={(e) => setField('bedType', e.target.value)}
                className={INPUT_CLASS}
              >
                {bedTypeOptions.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Daily Rate (₹ per day)</label>
            <input
              type="number"
              min="0"
              step="1"
              value={form.dailyRate ?? ''}
              onChange={(e) => setField('dailyRate', e.target.value)}
              placeholder="e.g., 1500"
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>
      );
    }
    if (type === 'add_price' || type === 'edit_price') {
      const isEdit = type === 'edit_price';
      const isTest = isEdit && target.itemType === 'TEST';
      return (
        <div className="space-y-4 text-xs">
          {isTest && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 font-semibold">
              Tests are fixed. You can change the price or turn the test on or off.
            </div>
          )}
          <div>
            <label className={LABEL_CLASS}>Type</label>
            {isEdit ? (
              <input
                type="text"
                value={PRICE_TYPE_LABELS[target.itemType] || target.itemType}
                disabled
                className={INPUT_CLASS}
              />
            ) : (
              <select
                value={form.itemType || ''}
                onChange={(e) => setField('itemType', e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="" disabled>
                  Choose type
                </option>
                {PRICE_CREATABLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PRICE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className={LABEL_CLASS}>Name</label>
            <input
              type="text"
              value={form.itemName || ''}
              disabled={isTest}
              onChange={(e) => setField('itemName', e.target.value)}
              placeholder="e.g., Amoxicillin 500 mg"
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLASS}>Unit</label>
              <input
                type="text"
                value={form.unit || ''}
                disabled={isTest}
                onChange={(e) => setField('unit', e.target.value)}
                placeholder="e.g., per tablet"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Price (₹)</label>
              <input
                type="number"
                min="0"
                max="999999.99"
                step="0.01"
                value={form.unitPrice ?? ''}
                onChange={(e) => setField('unitPrice', e.target.value)}
                placeholder="e.g., 10"
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            A price change applies to new orders only. Past bills keep the price they were placed at.
          </p>
        </div>
      );
    }
    if (type === 'add_disease') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Disease Name</label>
            <input
              type="text"
              value={form.displayName || ''}
              onChange={(e) => setField('displayName', e.target.value)}
              placeholder="e.g., Viral Fever"
              className={INPUT_CLASS}
            />
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            Names must be unique, ignoring case. After saving, edit the disease and type its ICD-10 code.
            Until a code is typed, the disease cannot be picked as a diagnosis.
          </p>
        </div>
      );
    }
    if (type === 'edit_disease') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Display Name</label>
            <input
              type="text"
              value={form.displayName || ''}
              onChange={(e) => setField('displayName', e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>ICD-10 Code</label>
            <input
              type="text"
              value={form.icd10Code || ''}
              onChange={(e) => setField('icd10Code', e.target.value.toUpperCase())}
              placeholder="e.g., A09 or J06.9"
              className={`${INPUT_CLASS} uppercase`}
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Type the code yourself. Leave it empty to remove the code. Without a code, the disease cannot be picked.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Dataset name (locked)
            </span>
            <span className="font-semibold text-slate-700">{target.originalName}</span>
          </div>
        </div>
      );
    }
    if (type === 'add_symptom') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Symptom Name</label>
            <input
              type="text"
              value={form.displayName || ''}
              onChange={(e) => setField('displayName', e.target.value)}
              placeholder="e.g., Loss of smell"
              className={INPUT_CLASS}
            />
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            Names must be unique, ignoring case. The symptom checker's AI will not use a new symptom. It works in consultation and admission only.
          </p>
        </div>
      );
    }
    if (type === 'edit_symptom') {
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Display Name</label>
            <input
              type="text"
              value={form.displayName || ''}
              onChange={(e) => setField('displayName', e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Dataset name (locked)
            </span>
            <span className="font-semibold text-slate-700">{target.originalName}</span>
          </div>
        </div>
      );
    }
    if (type === 'add_custom' || type === 'edit_custom') {
      const isEdit = type === 'edit_custom';
      return (
        <div className="space-y-4 text-xs">
          <div>
            <label className={LABEL_CLASS}>Name</label>
            <input
              type="text"
              value={form.itemName || ''}
              onChange={(e) => setField('itemName', e.target.value)}
              placeholder="e.g., Dressing change"
              maxLength={100}
              className={INPUT_CLASS}
            />
            <p className="text-[11px] text-slate-400 mt-1">Names must be unique, ignoring case.</p>
          </div>
          <div>
            <label className={LABEL_CLASS}>Default Price (₹)</label>
            <input
              type="number"
              min="0"
              max="999999.99"
              step="0.01"
              value={form.defaultPrice ?? ''}
              onChange={(e) => setField('defaultPrice', e.target.value)}
              placeholder="e.g., 150"
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            {isEdit
              ? 'The default price applies to lines added from now on. Lines already on a bill keep the price they were charged.'
              : 'The receptionist sees this default when adding the item to a bill, and can change the price on that line.'}
          </p>
        </div>
      );
    }
    return null;
  };
  // ---------- Render ----------
  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-y-auto p-6 lg:p-10 space-y-8 bg-[#FAFAF8] text-slate-800 font-['Plus_Jakarta_Sans',sans-serif] animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold text-red-600 uppercase tracking-widest block">
              System Configuration Matrix
            </span>
            {isLoading && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                Loading Masters
              </span>
            )}
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Hospital Masters & Bed Inventory
          </h1>
          <p className="text-sm font-medium text-slate-500 mt-1">
            Payment methods, admission advance, doctor fees, wards and beds, price list, diseases & symptoms, AI keys and custom billing. Changes save straight to the database.
            <span className="ml-2 font-bold text-slate-700">Admin: {adminName}</span>
          </p>
        </div>
        {/* Tab switcher */}
        <div className="flex flex-wrap bg-slate-200/80 p-1.5 rounded-2xl text-xs font-bold shadow-inner gap-1">
          <button
            onClick={() => setActiveTab('finance')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'finance'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-4 h-4 text-emerald-600" />
            <span>I. Financial Master</span>
          </button>
          <button
            onClick={() => setActiveTab('infrastructure')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'infrastructure'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4 text-red-600" />
            <span>II. Ward & Bed Master</span>
          </button>
          <button
            onClick={() => setActiveTab('price')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'price'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Pill className="w-4 h-4 text-amber-600" />
            <span>III. Price List</span>
          </button>
          <button
            onClick={() => setActiveTab('clinical')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'clinical'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Stethoscope className="w-4 h-4 text-blue-600" />
            <span>IV. Diseases & Symptoms</span>
          </button>
          <button
            onClick={() => setActiveTab('ai')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'ai'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Key className="w-4 h-4 text-indigo-600" />
            <span>V. AI Keys</span>
          </button>
          <button
            onClick={() => setActiveTab('custom')}
            className={`px-4 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'custom'
                ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4 text-violet-600" />
            <span>VI. Custom Billing</span>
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
      {/* ==================== MODULE I: FINANCIAL MASTER ==================== */}
      {activeTab === 'finance' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Admission advance */}
          <AdmissionAdvanceCard triggerToast={triggerToast} />
          {/* Doctor OPD fees */}
          <DoctorFeesCard triggerToast={triggerToast} />
          {/* Net receipts chart */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  Net Receipts by Payment Channel
                </h3>
                <p className="text-xs text-slate-400 font-medium">
                  Settlements, deposits, refunds and manual entries from the ledger. Refunds reduce the total.
                </p>
              </div>
              <div className="sm:text-right">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Net Total
                </span>
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatINR(netReceipts)}
                </span>
              </div>
            </div>
            {incomeRows.length === 0 ? (
              <div className="h-40 flex items-center justify-center text-xs text-slate-400 font-medium">
                No billing records yet. Settled bills will show here.
              </div>
            ) : (
              <div className="h-64 relative w-full">
                <canvas ref={incomeChartRef}></canvas>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Payment methods */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">1. Payment Methods</h3>
                  <p className="text-xs text-slate-400 font-medium">
                    Shown at the billing desk. Turn off instead of deleting.
                  </p>
                </div>
                <button
                  onClick={openAddMethod}
                  disabled={isSaving}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Method
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5 pl-5">Code</th>
                      <th className="p-3.5">Method</th>
                      <th className="p-3.5">Reference</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right pr-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {paymentMethods.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-400 font-medium">
                          No payment methods yet.
                        </td>
                      </tr>
                    ) : (
                      paymentMethods.map((m) => (
                        <tr key={m.code} className="hover:bg-slate-50 transition">
                          <td className="p-3.5 pl-5 font-bold text-slate-900">{m.code}</td>
                          <td className="p-3.5 font-semibold text-slate-800">{m.label}</td>
                          <td className="p-3.5 text-slate-600">
                            {m.requiresReference ? m.referenceLabel : 'None'}
                          </td>
                          <td className="p-3.5">
                            <StatusBadge active={m.isActive} />
                          </td>
                          <td className="p-3.5 text-right pr-5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditMethod(m)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title="Edit method"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {m.code === 'CASH' ? (
                                <span className="p-1 text-slate-300" title="CASH cannot be turned off">
                                  <Lock className="w-3.5 h-3.5" />
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleToggleMethod(m)}
                                  disabled={isSaving}
                                  className={ICON_BUTTON_CLASS}
                                  title={m.isActive ? 'Turn off' : 'Turn on'}
                                >
                                  {m.isActive ? (
                                    <PowerOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Power className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Payment types */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">2. Payment Types</h3>
                  <p className="text-xs text-slate-400 font-medium">
                    Cards and accounts under each method. Saved on each payment record.
                  </p>
                </div>
                <button
                  onClick={openAddType}
                  disabled={isSaving || paymentMethods.length === 0}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Type
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5 pl-5">Type Name</th>
                      <th className="p-3.5">Under Method</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right pr-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {allTypes.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-400 font-medium">
                          No payment types yet.
                        </td>
                      </tr>
                    ) : (
                      allTypes.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50 transition">
                          <td className="p-3.5 pl-5 font-bold text-slate-900">{t.label}</td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              {t.methodLabel} ({t.methodCode})
                            </span>
                          </td>
                          <td className="p-3.5">
                            <StatusBadge active={t.isActive} />
                          </td>
                          <td className="p-3.5 text-right pr-5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditType(t)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title="Rename type"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleType(t)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title={t.isActive ? 'Turn off' : 'Turn on'}
                              >
                                {t.isActive ? (
                                  <PowerOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ==================== MODULE II: WARD & BED MASTER ==================== */}
      {activeTab === 'infrastructure' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* KPI cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Hospital Wards</span>
                <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">{wards.length} Wards</div>
                <span className="text-[11px] text-slate-500 font-semibold mt-1 block">Clinical wings in the system</span>
              </div>
              <div className="w-12 h-12 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center">
                <Building2 className="w-6 h-6" />
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Beds</span>
                <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">{totalBeds} Beds</div>
                <span className="text-[11px] text-emerald-600 font-bold mt-1 block tabular-nums">{vacantBeds} Vacant</span>
              </div>
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
                <Bed className="w-6 h-6" />
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Current Inpatients</span>
                <div className="text-3xl font-extrabold text-red-600 mt-1 tabular-nums">{occupiedBeds} Occupied</div>
                <span className="text-[11px] text-red-600 font-bold mt-1 block">Beds with a patient now</span>
              </div>
              <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center">
                <Layers className="w-6 h-6" />
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Occupancy Rate</span>
                <div className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">{occupancyRate}%</div>
                <span className="text-[11px] text-slate-500 font-semibold mt-1 block">Live hospital load</span>
              </div>
              <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Wards */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Hospital Wards</h3>
                  <p className="text-xs text-slate-400 font-medium">Wards hold beds. Rates are set per bed.</p>
                </div>
                <button
                  onClick={openAddWard}
                  disabled={isSaving}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Ward
                </button>
              </div>
              <div className="p-4 space-y-3 flex-1 overflow-y-auto max-h-[500px]">
                {wards.length === 0 && (
                  <p className="text-center text-xs text-slate-400 font-medium py-6">No wards yet.</p>
                )}
                {wards.map((w) => {
                  const bedCount = (w.beds || []).length;
                  const occCount = (w.beds || []).filter((b) => isOccupiedStatus(b.status)).length;
                  const hasBeds = bedCount > 0;
                  return (
                    <div
                      key={w.id}
                      className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs text-slate-900">{w.name}</span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openRenameWard(w)}
                            disabled={isSaving}
                            className={ICON_BUTTON_CLASS}
                            title="Rename ward"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteWard(w)}
                            disabled={isSaving || hasBeds}
                            className={`${ICON_BUTTON_CLASS} hover:text-red-600`}
                            title={hasBeds ? 'Move or delete its beds first' : 'Delete ward'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 font-medium tabular-nums">
                        {occCount}/{bedCount} beds occupied
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {/* Beds */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Bed Master</h3>
                  <p className="text-xs text-slate-400 font-medium">
                    Occupied beds cannot be edited or deleted. Discharge the patient first.
                  </p>
                </div>
                <button
                  onClick={openAddBed}
                  disabled={isSaving || wards.length === 0}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Bed
                </button>
              </div>
              {/* Search & filters */}
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 items-center justify-between bg-slate-50/50">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search bed, ward, patient, MRN..."
                    value={bedSearchQuery}
                    onChange={(e) => setBedSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-1 focus:ring-red-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 w-full sm:w-auto">
                  <button
                    onClick={() => setBedStatusFilter('all')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                      bedStatusFilter === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    All ({totalBeds})
                  </button>
                  <button
                    onClick={() => setBedStatusFilter('occupied')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                      bedStatusFilter === 'occupied'
                        ? 'bg-red-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    Occupied ({occupiedBeds})
                  </button>
                  <button
                    onClick={() => setBedStatusFilter('vacant')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                      bedStatusFilter === 'vacant'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    Vacant ({vacantBeds})
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="p-3.5 pl-5">Bed</th>
                      <th className="p-3.5">Ward</th>
                      <th className="p-3.5">Type & Rate</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Current Inpatient</th>
                      <th className="p-3.5 text-right pr-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {filteredBeds.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400 font-medium">
                          No beds matching the filter.
                        </td>
                      </tr>
                    ) : (
                      filteredBeds.map((b) => {
                        const occupied = isOccupiedStatus(b.status);
                        const editTitle = occupied
                          ? 'Occupied. Discharge the patient first.'
                          : 'Edit bed';
                        const deleteTitle = occupied
                          ? 'Occupied. Discharge the patient first.'
                          : b.hasHistory
                          ? 'Has admission history, so it cannot be deleted.'
                          : 'Delete bed';
                        return (
                          <tr key={b.id} className="hover:bg-slate-50 transition">
                            <td className="p-3.5 pl-5">
                              <div className="font-bold text-slate-900 tabular-nums">{b.bedNumber}</div>
                            </td>
                            <td className="p-3.5 font-semibold text-slate-700">{b.wardName}</td>
                            <td className="p-3.5">
                              <div className="text-slate-700">{b.bedType}</div>
                              <div className="text-[10px] text-emerald-600 font-bold tabular-nums">
                                {formatINR(b.dailyRate)}/day
                              </div>
                            </td>
                            <td className="p-3.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                  occupied
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {occupied ? 'Occupied' : 'Vacant'}
                              </span>
                            </td>
                            <td className="p-3.5">
                              {occupied && (b.assignedPatientName || b.assignedPatientMrn) ? (
                                <div>
                                  <div className="font-bold text-slate-800">{b.assignedPatientName || '—'}</div>
                                  <div className="text-[10px] text-slate-500 font-semibold tabular-nums">
                                    {b.assignedPatientMrn || ''}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400 italic">Empty bay</span>
                              )}
                            </td>
                            <td className="p-3.5 text-right pr-5">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => openEditBed(b)}
                                  disabled={isSaving || !b.canEdit}
                                  className={ICON_BUTTON_CLASS}
                                  title={editTitle}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteBed(b)}
                                  disabled={isSaving || !b.canDelete}
                                  className={`${ICON_BUTTON_CLASS} hover:text-red-600`}
                                  title={deleteTitle}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ==================== MODULE III: PRICE LIST ==================== */}
      {activeTab === 'price' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">III. Price List</h3>
              <p className="text-xs text-slate-400 font-medium">
                Medicines, injections, IV fluids and tests. Turn items off instead of deleting.
                A price change applies to new orders only. Past bills keep their price.
              </p>
              <p className="text-xs text-slate-500 font-semibold mt-1">
                Tests are fixed. Only their price and on/off can change.
              </p>
            </div>
            <button
              onClick={openAddPrice}
              disabled={isSaving}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-center justify-between bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-1.5">
                {PRICE_FILTERS.map((f) => {
                  const label = f === 'ALL' ? 'All' : PRICE_TYPE_LABELS[f];
                  const selected = priceFilter === f;
                  return (
                    <button
                      key={f}
                      onClick={() => setPriceFilter(f)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                        selected
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {label} ({priceCounts[f] || 0})
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full lg:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search item, unit, type..."
                  value={priceSearch}
                  onChange={(e) => setPriceSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>
            <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="p-3.5 pl-5">Item</th>
                    <th className="p-3.5">Type</th>
                    <th className="p-3.5">Unit</th>
                    <th className="p-3.5 text-right">Price</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right pr-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredPriceItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 font-medium">
                        No items matching the filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPriceItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-3.5 pl-5 font-bold text-slate-900">{item.itemName}</td>
                        <td className="p-3.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            {PRICE_TYPE_LABELS[item.itemType] || item.itemType}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-600">{item.unit}</td>
                        <td className="p-3.5 text-right font-bold text-slate-900 tabular-nums">
                          {formatINR(item.unitPrice)}
                        </td>
                        <td className="p-3.5">
                          <StatusBadge active={item.isActive} />
                        </td>
                        <td className="p-3.5 text-right pr-5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEditPrice(item)}
                              disabled={isSaving}
                              className={ICON_BUTTON_CLASS}
                              title={item.itemType === 'TEST' ? 'Edit price' : 'Edit item'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleTogglePrice(item)}
                              disabled={isSaving}
                              className={ICON_BUTTON_CLASS}
                              title={item.isActive ? 'Turn off' : 'Turn on'}
                            >
                              {item.isActive ? (
                                <PowerOff className="w-3.5 h-3.5" />
                              ) : (
                                <Power className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* ==================== MODULE IV: DISEASES & SYMPTOMS ==================== */}
      {activeTab === 'clinical' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">IV. Diseases & Symptoms</h3>
              <p className="text-xs text-slate-400 font-medium">
                Pick-only lists for consultation and admission. Turn off instead of deleting.
                Display names must be unique, ignoring case.
              </p>
              <p className="text-xs text-amber-700 font-semibold mt-1">
                The symptom checker's AI only knows the original dataset. New symptoms and diseases work in
                consultation and admission, but the checker will not use them.
              </p>
              <p className="text-xs text-slate-500 font-semibold mt-1">
                Active diseases without an ICD-10 code: {diseasesWithoutCode}. They cannot be picked until a code is typed.
              </p>
            </div>
            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search disease, symptom, code..."
                value={clinicalSearch}
                onChange={(e) => setClinicalSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Diseases */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Diseases</h3>
                  <p className="text-xs text-slate-400 font-medium">{diseases.length} in the list</p>
                </div>
                <button
                  onClick={openAddDisease}
                  disabled={isSaving}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Disease
                </button>
              </div>
              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="p-3.5 pl-5">Disease</th>
                      <th className="p-3.5">ICD-10</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right pr-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {filteredDiseases.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-8 text-center text-slate-400 font-medium">
                          No diseases matching the search.
                        </td>
                      </tr>
                    ) : (
                      filteredDiseases.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50 transition">
                          <td className="p-3.5 pl-5">
                            <div className="font-bold text-slate-900">{d.displayName}</div>
                            {d.originalName !== d.displayName && (
                              <div className="text-[10px] text-slate-400 font-medium">
                                Dataset: {d.originalName}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5">
                            {d.icd10Code ? (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 tabular-nums">
                                {d.icd10Code}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                No code yet
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <StatusBadge active={d.isActive} />
                          </td>
                          <td className="p-3.5 text-right pr-5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditDisease(d)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title="Edit disease"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleDisease(d)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title={d.isActive ? 'Turn off' : 'Turn on'}
                              >
                                {d.isActive ? (
                                  <PowerOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Symptoms */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Symptoms</h3>
                  <p className="text-xs text-slate-400 font-medium">{symptoms.length} in the list</p>
                </div>
                <button
                  onClick={openAddSymptom}
                  disabled={isSaving}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Symptom
                </button>
              </div>
              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="p-3.5 pl-5">Symptom</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right pr-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {filteredSymptoms.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="p-8 text-center text-slate-400 font-medium">
                          No symptoms matching the search.
                        </td>
                      </tr>
                    ) : (
                      filteredSymptoms.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50 transition">
                          <td className="p-3.5 pl-5">
                            <div className="font-bold text-slate-900">{s.displayName}</div>
                            <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" />
                              Dataset name: {s.originalName}
                            </div>
                          </td>
                          <td className="p-3.5">
                            <StatusBadge active={s.isActive} />
                          </td>
                          <td className="p-3.5 text-right pr-5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditSymptom(s)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title="Rename symptom"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleSymptom(s)}
                                disabled={isSaving}
                                className={ICON_BUTTON_CLASS}
                                title={s.isActive ? 'Turn off' : 'Turn on'}
                              >
                                {s.isActive ? (
                                  <PowerOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ==================== MODULE V: AI KEYS ==================== */}
      {activeTab === 'ai' && <AiKeysPanel triggerToast={triggerToast} />}
      {/* ==================== MODULE VI: CUSTOM BILLING ==================== */}
      {activeTab === 'custom' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">VI. Custom Billing</h3>
              <p className="text-xs text-slate-400 font-medium">
                Named charges the receptionist can add to a bill, such as a dressing change. Each item has a default price.
                The receptionist can change the price on that bill line. Nothing is deleted. Turn items off instead.
              </p>
              <p className="text-xs text-slate-500 font-semibold mt-1">
                Names must be unique, ignoring case.
              </p>
            </div>
            <button
              onClick={openAddCustom}
              disabled={isSaving}
              className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-center justify-between bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-1.5">
                {CUSTOM_FILTERS.map((f) => {
                  const label = f === 'ALL' ? 'All' : f === 'ON' ? 'Active' : 'Off';
                  const selected = customStatusFilter === f;
                  return (
                    <button
                      key={f}
                      onClick={() => setCustomStatusFilter(f)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer tabular-nums ${
                        selected
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {label} ({customCounts[f] || 0})
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full lg:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search item name..."
                  value={customSearch}
                  onChange={(e) => setCustomSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
              </div>
            </div>
            <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-900 font-bold uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="p-3.5 pl-5">Item</th>
                    <th className="p-3.5 text-right">Default Price</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Last Changed</th>
                    <th className="p-3.5 text-right pr-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredCustomItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400 font-medium">
                        {customItems.length === 0
                          ? 'No custom billing items yet. Add one to make it available at the billing desk.'
                          : 'No items matching the filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredCustomItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-3.5 pl-5 font-bold text-slate-900">{item.itemName}</td>
                        <td className="p-3.5 text-right font-bold text-slate-900 tabular-nums">
                          {formatINR(item.defaultPrice)}
                        </td>
                        <td className="p-3.5">
                          <StatusBadge active={item.isActive} />
                        </td>
                        <td className="p-3.5 text-slate-500 tabular-nums">
                          {formatDateTime(item.updatedAt) || '—'}
                        </td>
                        <td className="p-3.5 text-right pr-5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEditCustom(item)}
                              disabled={isSaving}
                              className={ICON_BUTTON_CLASS}
                              title="Edit item"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleCustom(item)}
                              disabled={isSaving}
                              className={ICON_BUTTON_CLASS}
                              title={item.isActive ? 'Turn off' : 'Turn on'}
                            >
                              {item.isActive ? (
                                <PowerOff className="w-3.5 h-3.5" />
                              ) : (
                                <Power className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* ==================== MODALS ==================== */}
      {modal && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleModalSubmit}
            className="bg-white rounded-3xl max-w-md w-full p-7 shadow-2xl border border-slate-100 animate-in fade-in duration-200 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-red-600">
                  Master Configuration
                </span>
                <h3 className="text-lg font-black text-slate-900">{MODAL_TITLES[modal.type]}</h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && (
              <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            {renderModalFields()}
            <div className="pt-5 mt-5 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 cursor-pointer text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer text-xs disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : MODAL_SUBMIT_LABELS[modal.type]}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
