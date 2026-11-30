import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { aiService, queueService, mastersService } from '../../services/api';
import { 
  Send, 
  RotateCcw, 
  AlertTriangle, 
  ShieldCheck, 
  Activity, 
  Sparkles, 
  CheckCircle2, 
  Search, 
  X, 
  Plus,
  Brain, 
  Play, 
  ArrowRight, 
  Ticket 
} from 'lucide-react';

// Baseline 132-Symptom fallback dataset (matches backend Keras vector features)
const DEFAULT_RAW_SYMPTOMS = [
  'itching', 'skin_rash', 'nodal_skin_eruptions', 'continuous_sneezing', 'shivering', 'chills', 
  'joint_pain', 'stomach_pain', 'acidity', 'ulcers_on_tongue', 'muscle_wasting', 'vomiting', 
  'burning_micturition', 'spotting_urination', 'fatigue', 'weight_gain', 'anxiety', 
  'cold_hands_and_feets', 'mood_swings', 'weight_loss', 'restlessness', 'lethargy', 
  'patches_in_throat', 'irregular_sugar_level', 'cough', 'high_fever', 'sunken_eyes', 
  'breathlessness', 'sweating', 'dehydration', 'indigestion', 'headache', 'yellowish_skin', 
  'dark_urine', 'nausea', 'loss_of_appetite', 'pain_behind_the_eyes', 'back_pain', 
  'constipation', 'abdominal_pain', 'diarrhoea', 'mild_fever', 'yellow_urine', 
  'yellowing_of_eyes', 'acute_liver_failure', 'fluid_overload', 'swelling_of_stomach', 
  'swelled_lymph_nodes', 'malaise', 'blurred_and_distorted_vision', 'phlegm', 
  'throat_irritation', 'redness_of_eyes', 'sinus_pressure', 'runny_nose', 'congestion', 
  'chest_pain', 'weakness_in_limbs', 'fast_heart_rate', 'pain_during_bowel_movements', 
  'pain_in_anal_region', 'bloody_stool', 'irritation_in_anus', 'neck_pain', 'dizziness', 
  'cramps', 'bruising', 'obesity', 'swollen_legs', 'swollen_blood_vessels', 
  'puffy_face_and_eyes', 'enlarged_thyroid', 'brittle_nails', 'swollen_extremeties', 
  'excessive_hunger', 'extra_marital_contacts', 'drying_and_tingling_lips', 'slurred_speech', 
  'knee_pain', 'hip_joint_pain', 'muscle_weakness', 'stiff_neck', 'swelling_joints', 
  'movement_stiffness', 'spinning_movements', 'loss_of_balance', 'unsteadiness', 
  'weakness_of_one_body_side', 'loss_of_smell', 'bladder_discomfort', 'foul_smell_of_urine', 
  'continuous_feel_of_urine', 'passage_of_gases', 'internal_itching', 'toxic_look_(typhos)', 
  'depression', 'irritability', 'muscle_pain', 'altered_sensorium', 'red_spots_over_body', 
  'belly_pain', 'abnormal_menstruation', 'dischromic_patches', 'watering_from_eyes', 
  'increased_appetite', 'polyuria', 'family_history', 'mucoid_sputum', 'rusty_sputum', 
  'lack_of_concentration', 'visual_disturbances', 'receiving_blood_transfusion', 
  'receiving_unsterile_injections', 'coma', 'stomach_bleeding', 'distention_of_abdomen', 
  'history_of_alcohol_consumption', 'blood_in_sputum', 'prominent_veins_on_calf', 
  'palpitations', 'painful_walking', 'pus_filled_pimples', 'blackheads', 'scurring', 
  'skin_peeling', 'silver_like_dusting', 'small_dents_in_nails', 'inflammatory_nails', 
  'blister', 'red_sore_around_nose', 'yellow_crust_ooze'
];

const EMERGENCY_SYMPTOMS = new Set([
  'chest_pain', 'breathlessness', 'coma', 'stomach_bleeding', 
  'acute_liver_failure', 'altered_sensorium', 'slurred_speech',
  'weakness_of_one_body_side', 'loss_of_balance'
]);

const formatSymptomName = (id = '') => {
  return id
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export default function SymptomCheckerPage() {
  const [symptomMasterList, setSymptomMasterList] = useState(() => 
    DEFAULT_RAW_SYMPTOMS.map((id) => ({
      id,
      name: formatSymptomName(id),
      isEmergency: EMERGENCY_SYMPTOMS.has(id)
    }))
  );

  const [selectedSymptoms, setSelectedSymptoms] = useState([]);
  const [predictionResult, setPredictionResult] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [isPredicting, setIsPredicting] = useState(false);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [isDispatched, setIsDispatched] = useState(false);

  const navigate = useNavigate();
  const { user, currentUser } = useAuth();
  const activeUser = user || currentUser;
  const { showToast } = useToast();

  // Load database symptoms master if available
  useEffect(() => {
    let isMounted = true;
    const fetchMasters = async () => {
      try {
        if (mastersService?.getSymptoms) {
          const res = await mastersService.getSymptoms();
          if (isMounted && Array.isArray(res) && res.length > 0) {
            const mapped = res.map((item) => {
              const rawId = item.originalName || item.id || '';
              return {
                id: rawId,
                name: item.displayName || formatSymptomName(rawId),
                isEmergency: EMERGENCY_SYMPTOMS.has(rawId)
              };
            });
            setSymptomMasterList(mapped);
          }
        }
      } catch (err) {
        // Safe fallback to pre-defined vector mapping
        console.warn('Using baseline symptom set:', err?.message || err);
      }
    };
    fetchMasters();
    return () => { isMounted = false; };
  }, []);

  const toggleSymptom = (id) => {
    setSelectedSymptoms((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setPredictionResult(null);
    setIsDispatched(false);
  };

  const removeSymptom = (id) => {
    setSelectedSymptoms((prev) => prev.filter((item) => item !== id));
    setPredictionResult(null);
    setIsDispatched(false);
  };

  const clearAll = () => {
    setSelectedSymptoms([]);
    setPredictionResult(null);
    setIsDispatched(false);
    showToast('Selections and prediction reset.');
  };

  // Run Real Backend ML Differential Model
  const runPrediction = async () => {
    if (selectedSymptoms.length === 0) {
      showToast('Please select at least 1 symptom before predicting.', 'error');
      return;
    }

    setIsPredicting(true);
    setIsDispatched(false);

    try {
      const res = await aiService.predictDifferential(selectedSymptoms);
      setPredictionResult(res);
      setIsModalOpen(false);

      const rawConf = res?.confidence ?? 0;
      const topPerc = Math.round(rawConf > 1 ? rawConf : rawConf * 100);
      showToast(`AI Differential Ready: ${res?.disease || 'Completed'} (${topPerc}%)`, 'success');
    } catch (err) {
      console.error('Prediction API Error:', err);
      const detail = err?.response?.data?.detail || err?.message || 'Failed to compute clinical prediction.';
      showToast(typeof detail === 'string' ? detail : JSON.stringify(detail), 'error');
    } finally {
      setIsPredicting(false);
    }
  };

  // Filter symptoms in modal
  const filteredSymptoms = useMemo(() => {
    return symptomMasterList.filter((s) => {
      const matchesSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            s.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesTab = activeTab === 'all' || selectedSymptoms.includes(s.id);
      return matchesSearch && matchesTab;
    });
  }, [symptomMasterList, searchQuery, activeTab, selectedSymptoms]);

  // Derived Values from Real Model Response
  const topPerc = useMemo(() => {
    if (!predictionResult) return 0;
    const val = predictionResult.confidence ?? 0;
    return Math.round(val > 1 ? val : val * 100);
  }, [predictionResult]);

  const topName = predictionResult?.disease || 'Awaiting Prediction';

  const differentials = useMemo(() => {
    if (!predictionResult) {
      return [{ name: 'Click "Predict Diagnosis" to run AI differential', val: 0, color: 'bg-slate-200' }];
    }
    const list = predictionResult.topDifferentials || predictionResult.top_differentials || [];
    if (!Array.isArray(list) || list.length === 0) {
      return [{ name: predictionResult.disease || 'Primary Indication', val: topPerc, color: 'bg-red-600' }];
    }
    return list.map((d, idx) => {
      const rawVal = d.concordancePercent ?? d.concordance_percent ?? (d.confidence > 1 ? d.confidence : d.confidence * 100) ?? 0;
      const val = Math.round(rawVal);
      const color = idx === 0 ? 'bg-red-600' : idx === 1 ? 'bg-amber-500' : 'bg-blue-500';
      return {
        name: d.disease || `Differential ${idx + 1}`,
        val,
        color
      };
    });
  }, [predictionResult, topPerc]);

  const isCritical = Boolean(predictionResult?.isCritical || predictionResult?.is_critical);
  const esiLevel = predictionResult?.esiLevel || predictionResult?.esi_level || '-';
  const recommendation = predictionResult?.summaryNote || predictionResult?.summary_note || (
    predictionResult
      ? (isCritical 
          ? 'EMERGENCY ESCALATION REQUIRED: Clinical indicators suggest acute emergent condition. Please proceed immediately to Emergency or speak to Front Desk.'
          : 'OUTPATIENT EVALUATION: Please schedule an in-person consultation with an attending physician for formal diagnostic assessment.')
      : 'Select present clinical symptoms from the 132 indicators list and click "Predict Diagnosis" to generate diagnostic inference.'
  );

  const circumference = 502.6;
  const strokeDashoffset = circumference - (topPerc / 100) * circumference;

  // Request Official Token through Reception Desk (No Fake Vitals, No Direct Triage Push)
  const handleRequestToken = async () => {
    if (!predictionResult) {
      showToast('Please run "Predict Diagnosis" first before requesting an OPD token.', 'error');
      return;
    }

    setIsSubmittingRequest(true);
    try {
      const symptomDisplayNames = selectedSymptoms.map((id) => formatSymptomName(id));
      const primaryDisease = predictionResult.disease || 'General Symptoms';
      const urgencyLevel = isCritical ? 'Emergency' : (predictionResult.urgency ? String(predictionResult.urgency).toUpperCase() : 'ROUTINE');

      const requestPayload = {
        symptoms: `${primaryDisease} — Indicators: ${symptomDisplayNames.slice(0, 4).join(', ')}`,
        rawSymptoms: selectedSymptoms,
        preferredDoctor: 'Auto-Assign Available Duty Physician',
        urgency: urgencyLevel,
        notes: `AI Differential: ${primaryDisease} (${topPerc}% confidence, ${esiLevel}). ${recommendation}`
      };

      await queueService.createTokenRequest(requestPayload);

      setIsDispatched(true);
      showToast('Consultation request sent to Receptionist Desk! Reception will review and issue your token.', 'success');
    } catch (err) {
      console.error('Error creating token request:', err);
      const detail = err?.response?.data?.detail || err?.message || 'Failed to submit consultation request. Please try again.';
      showToast(typeof detail === 'string' ? detail : JSON.stringify(detail), 'error');
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6 animate-in fade-in duration-200">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-extrabold text-red-600 uppercase tracking-widest block mb-1">
            Clinical AI • Deep Learning Differential Classifier
          </span>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Interactive Symptom Checker</h2>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            Select present clinical indicators from the 132-symptom dataset and launch neural prediction.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={clearAll}
            className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2.5 text-xs font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl border border-slate-200/80 transition flex items-center gap-2 cursor-pointer"
          >
            <Brain className="w-3.5 h-3.5 text-red-600" />
            <span>Select Symptoms ({selectedSymptoms.length})</span>
          </button>

          <button
            onClick={runPrediction}
            disabled={isPredicting || selectedSymptoms.length === 0}
            className="px-4 py-2.5 text-xs font-extrabold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-red-400" />
            <span>{isPredicting ? 'Computing Inference...' : 'Predict Diagnosis'}</span>
          </button>

          <button
            onClick={handleRequestToken}
            disabled={!predictionResult || isDispatched || isSubmittingRequest}
            className={`px-4 py-2.5 text-xs font-bold text-white rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer ${
              isDispatched 
                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25' 
                : 'bg-red-600 hover:bg-red-700 disabled:opacity-50 shadow-red-600/25'
            }`}
          >
            {isDispatched ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                <span>Queued at Reception</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmittingRequest ? 'Submitting...' : 'Request OPD Token'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Dispatched Notification Banner with Action to Track Token */}
      {isDispatched && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-black text-emerald-950">Consultation Request Queued at Reception Desk</p>
              <p className="text-[11px] font-semibold text-emerald-700">
                Acuity Level <strong>{esiLevel}</strong> assigned. The receptionist desk will review your submission and issue an official OPD token.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/patient-token')}
              className="px-3.5 py-2 text-xs font-extrabold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
            >
              <Ticket className="w-3.5 h-3.5 text-emerald-700" />
              <span>Track Live Token</span>
              <ArrowRight className="w-3 h-3 text-emerald-700" />
            </button>
          </div>
        </div>
      )}

      {/* Selected Symptoms Staging Panel */}
      <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-red-600" />
            Selected Symptoms ({selectedSymptoms.length})
          </label>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsModalOpen(true)}
              className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add More Indicators</span>
            </button>
          </div>
        </div>

        {selectedSymptoms.length === 0 ? (
          <div className="py-6 text-center border-2 border-dashed border-slate-200 rounded-xl bg-white/60">
            <p className="text-xs font-semibold text-slate-500">
              No symptoms selected yet. Open the selector to choose from the verified clinical indicators.
            </p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-3 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-sm transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Open Symptom Selector</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {selectedSymptoms.map((id) => (
                <span
                  key={id}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs flex items-center gap-2 group hover:border-red-300 transition"
                >
                  <span>{formatSymptomName(id)}</span>
                  <button
                    onClick={() => removeSymptom(id)}
                    className="text-slate-400 hover:text-red-600 transition cursor-pointer"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>

            {!predictionResult && (
              <div className="pt-2 flex items-center justify-between text-xs text-amber-700 bg-amber-50/70 border border-amber-200/80 px-3.5 py-2 rounded-xl">
                <span>Symptoms selected. Click <strong>"Predict Diagnosis"</strong> to launch AI inference.</span>
                <button
                  onClick={runPrediction}
                  disabled={isPredicting}
                  className="font-extrabold text-amber-900 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3 h-3 fill-amber-900" />
                  <span>{isPredicting ? 'Computing...' : 'Run Now'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* AI Gauge & Differential Synthesis Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-slate-50 p-6 sm:p-7 rounded-3xl border border-slate-200/80 items-center">
        
        {/* SVG Circular Gauge */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center">
          <div className="relative w-48 h-48 flex items-center justify-center">
            <svg className="transform -rotate-90 w-48 h-48">
              <circle
                cx="96"
                cy="96"
                r="80"
                stroke="#e2e8f0"
                strokeWidth="14"
                fill="transparent"
              />
              <circle
                cx="96"
                cy="96"
                r="80"
                stroke={!predictionResult ? '#cbd5e1' : isCritical ? '#dc2626' : topPerc > 70 ? '#ea580c' : '#2563eb'}
                strokeWidth="14"
                fill="transparent"
                strokeDasharray="502.6"
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center text-center px-4">
              <span className="text-3xl font-black text-slate-950 tabular-nums">{topPerc}%</span>
              <span className="text-[10px] font-extrabold text-red-600 uppercase tracking-wider mt-1 line-clamp-2">
                {topName}
              </span>
              <span className="text-[10px] font-bold text-slate-500 mt-0.5">
                {predictionResult ? `Acuity: ${esiLevel}` : 'Awaiting Inference'}
              </span>
            </div>
          </div>
        </div>

        {/* Differential Concordance Bars & Recommendation */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Top Differential Diagnoses
              </h4>
              <span className="text-[11px] font-bold text-slate-500">
                {predictionResult ? 'Model Concordance' : 'Status: Idle'}
              </span>
            </div>
            <div className="space-y-3">
              {differentials.map((d, idx) => (
                <div key={idx}>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>{d.name}</span>
                    <span className="tabular-nums font-semibold">{d.val}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`${d.color} h-full rounded-full transition-all duration-500`}
                      style={{ width: `${d.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={`p-5 rounded-2xl border ${
            isCritical 
              ? 'bg-red-50/70 border-red-200 text-red-950' 
              : 'bg-white border-slate-200/80 text-slate-900'
          }`}>
            <h4 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              {isCritical ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <span className="text-red-600">Urgent Clinical Escalation</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span className="text-slate-500">Clinical Recommendation</span>
                </>
              )}
            </h4>
            <p className="text-xs leading-relaxed font-medium text-slate-700">
              {recommendation}
            </p>
          </div>
        </div>
      </div>

      {/* Symptom Selection Popup Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div 
            className="bg-white w-full max-w-3xl rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/50">
              <div>
                <span className="text-[10px] font-extrabold text-red-600 uppercase tracking-widest block">
                  {symptomMasterList.length} Clinical Indicators
                </span>
                <h3 className="text-lg font-black text-slate-900">Symptom Selector</h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Filter Bar */}
            <div className="p-4 sm:px-6 bg-white border-b border-slate-100 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search symptoms (e.g. fever, headache, chest pain, nausea)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 transition"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setActiveTab('all')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      activeTab === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    All Symptoms ({symptomMasterList.length})
                  </button>
                  <button
                    onClick={() => setActiveTab('selected')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      activeTab === 'selected'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Selected ({selectedSymptoms.length})
                  </button>
                </div>

                <span className="text-[11px] font-bold text-slate-400">
                  {filteredSymptoms.length} matching
                </span>
              </div>
            </div>

            {/* Scrollable Symptoms Grid */}
            <div className="p-5 sm:p-6 overflow-y-auto max-h-[50vh] flex-1">
              {filteredSymptoms.length === 0 ? (
                <div className="py-12 text-center text-slate-400">
                  <p className="text-xs font-bold">No matching symptoms found for "{searchQuery}".</p>
                  <button
                    onClick={() => setSearchQuery('')}
                    className="mt-2 text-xs font-bold text-red-600 hover:underline"
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {filteredSymptoms.map((s) => {
                    const isSelected = selectedSymptoms.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        onClick={() => toggleSymptom(s.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-600/30'
                            : s.isEmergency
                            ? 'bg-red-50/70 text-red-950 border-red-200 hover:bg-red-100'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>{s.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer with Predict & Close Options */}
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
              <button
                onClick={clearAll}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 transition cursor-pointer"
              >
                Clear All
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={runPrediction}
                  disabled={isPredicting || selectedSymptoms.length === 0}
                  className="px-5 py-2.5 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-md shadow-red-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isPredicting ? 'Computing Inference...' : 'Predict Diagnosis'}</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}