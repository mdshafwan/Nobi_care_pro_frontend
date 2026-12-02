import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { aiService } from '../../services/api';
import {
  ScanLine,
  UploadCloud,
  FileText,
  RefreshCw,
  Printer,
  AlertTriangle,
} from 'lucide-react';


const ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg'];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB, same limit as the server
const POLL_INTERVAL_MS = 3000;
const NOT_STATED = 'Not stated in report';


const STATUS_PILL = {
  PROCESSING: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
};


const STATUS_TEXT = {
  PROCESSING: 'Reading',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};


const BIOMARKER_PILL = {
  HIGH: 'bg-rose-100 text-rose-700',
  LOW: 'bg-amber-100 text-amber-800',
  NORMAL: 'bg-emerald-100 text-emerald-700',
};


// Shows the reason the server sent. Falls back to a plain message.
function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}


// Shows the saved text, or the agreed wording when it is empty.
function shown(value) {
  return typeof value === 'string' && value.trim() ? value : NOT_STATED;
}


export default function LabOcrPage() {
  const { user } = useAuth();
  const toastCtx = useToast?.();
  const fileInputRef = useRef(null);


  // Identity comes from the login only. The form never sends it.
  const patientName = user?.name || '';
  const patientMrn = (user?.mrn || '').trim();


  const [reports, setReports] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [showText, setShowText] = useState(false);


  const triggerToast = (message, type = 'info', title = 'Diagnostic Portal') => {
    if (toastCtx?.addToast) {
      toastCtx.addToast({ type, title, message });
    } else if (toastCtx?.showToast) {
      toastCtx.showToast(message, type);
    }
  };


  const loadReports = useCallback(async () => {
    if (!patientMrn) {
      setLoading(false);
      return;
    }
    try {
      const list = await aiService.getPatientLabReports(patientMrn);
      const safeList = Array.isArray(list) ? list : [];
      setReports(safeList);
      setListError('');
      setSelectedId((prev) => {
        if (prev && safeList.some((r) => r.id === prev)) return prev;
        return safeList.length > 0 ? safeList[0].id : null;
      });
    } catch (err) {
      setListError(errorText(err, 'Could not load your lab reports. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [patientMrn]);


  useEffect(() => {
    loadReports();
  }, [loadReports]);


  // Check status every 3 seconds, only while a report is still being read.
  const anyProcessing = reports.some((r) => r.status === 'PROCESSING');
  useEffect(() => {
    if (!anyProcessing) return undefined;
    const timer = setInterval(loadReports, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [anyProcessing, loadReports]);


  const selected = reports.find((r) => r.id === selectedId) || null;
  const canUpload = Boolean(patientMrn) && !uploading;


  const handleSelect = (id) => {
    setSelectedId(id);
    setShowText(false);
  };


  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // lets the same file be chosen again later
    if (!file) return;


    const dot = file.name.lastIndexOf('.');
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setUploadError('Choose a PDF, PNG, JPG or JPEG file. Nothing was saved.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('The file is larger than 10 MB. Nothing was saved.');
      return;
    }
    if (!patientMrn) {
      setUploadError('No patient record is linked to this login. Nothing was saved.');
      return;
    }


    setUploading(true);
    setUploadError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const created = await aiService.uploadLabReport(formData);
      setReports((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setSelectedId(created.id);
      setShowText(false);
      triggerToast('Report uploaded. Reading has started.', 'success', 'Upload Received');
    } catch (err) {
      setUploadError(errorText(err, 'The report could not be uploaded. Nothing was saved.'));
    } finally {
      setUploading(false);
    }
  };


  const handlePrint = () => {
    window.print();
  };


  return (
    <div className="flex-1 flex flex-col min-w-0 font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-800 space-y-8 animate-in fade-in duration-200">

      {/* Title */}
      <div>
        <div className="flex items-center gap-2 text-[10px] font-extrabold text-red-600 uppercase tracking-widest mb-1">
          <ScanLine className="w-4 h-4 text-red-600" />
          Diagnostic Lab Reports
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Lab Reports
        </h1>
        <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
          Upload your own lab report (PDF, PNG, JPG or JPEG, up to 10 MB). Values are read only from the file you upload.
          <span className="ml-2 font-bold text-slate-700">
            Patient: {patientName || NOT_STATED} (<span className="tabular-nums">{shown(patientMrn)}</span>)
          </span>
        </p>
      </div>


      {/* Upload */}
      <div className="space-y-3">
        {!patientMrn && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs font-semibold text-amber-800">
            No patient record is linked to this login, so uploads are turned off.
          </div>
        )}

        <label
          className={`group relative block border-2 border-dashed rounded-3xl p-8 text-center bg-white shadow-sm transition-all ${
            canUpload
              ? 'cursor-pointer border-slate-200 hover:border-red-400 hover:shadow-md'
              : 'cursor-not-allowed border-slate-200 opacity-60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            className="hidden"
            onChange={handleFileChange}
            disabled={!canUpload}
          />
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
            {uploading ? (
              <RefreshCw className="w-7 h-7 animate-spin" />
            ) : (
              <UploadCloud className="w-7 h-7 stroke-[2.2]" />
            )}
          </div>
          <span className="block text-sm font-extrabold text-slate-900">
            {uploading ? 'Uploading your report...' : 'Upload a lab report (PDF, PNG, JPG, JPEG)'}
          </span>
          <span className="block text-xs text-slate-400 font-medium mt-1">
            The report is saved to your own record only.
          </span>
        </label>

        {uploadError && (
          <div className="flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs font-semibold text-rose-800">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>


      {/* Reports list and detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

        {/* Left: list of uploads */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-4 border border-slate-200/80 shadow-sm">
          <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider px-2 pt-2 pb-3">
            Your Uploads
          </h3>

          {loading && (
            <p className="px-2 py-4 text-xs font-semibold text-slate-500">Loading your reports...</p>
          )}

          {!loading && listError && (
            <p className="mx-2 mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {listError}
            </p>
          )}

          {!loading && !listError && reports.length === 0 && (
            <p className="px-2 py-4 text-xs font-semibold text-slate-500">
              No lab reports yet. Upload a report to start.
            </p>
          )}

          <div className="space-y-2">
            {reports.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelect(r.id)}
                className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                  selectedId === r.id
                    ? 'border-red-300 bg-red-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900 tabular-nums">{r.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${
                      STATUS_PILL[r.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {STATUS_TEXT[r.status] || shown(r.status)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 font-semibold mt-1 truncate">
                  {shown(r.testName)}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: selected report */}
        <div className="lg:col-span-8">
          {!selected ? (
            <div className="bg-white rounded-3xl p-8 border border-slate-200/80 shadow-sm text-center text-xs font-semibold text-slate-500">
              Upload a report or pick one from the list to see its values here.
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm space-y-5">

              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Report <span className="tabular-nums">{selected.id}</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                    {shown(selected.testName)}
                  </h2>
                  {selected.status !== 'PROCESSING' && (
                    <div className="text-xs text-slate-500 font-semibold mt-1">
                      Collected: {shown(selected.collectionDate)}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1.5 rounded-full border text-xs font-extrabold ${
                      STATUS_PILL[selected.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {STATUS_TEXT[selected.status] || shown(selected.status)}
                  </span>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all cursor-pointer"
                    title="Print"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Status body */}
              {selected.status === 'PROCESSING' && (
                <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm font-semibold text-amber-800">
                  <RefreshCw className="w-5 h-5 animate-spin flex-shrink-0" />
                  <span>Reading your report. This page checks every 3 seconds and updates when it is done.</span>
                </div>
              )}

              {selected.status === 'FAILED' && (
                <div className="flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-2xl p-4 text-sm font-semibold text-rose-800">
                  <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <span>{selected.message?.trim() || 'The report could not be read.'}</span>
                </div>
              )}

              {selected.status === 'COMPLETED' && (
                selected.biomarkers?.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase text-[10px] tracking-wider">
                          <th className="py-3 px-4 rounded-l-xl">Biomarker</th>
                          <th className="py-3 px-4">Value</th>
                          <th className="py-3 px-4">Unit</th>
                          <th className="py-3 px-4">Reference Range</th>
                          <th className="py-3 px-4 rounded-r-xl text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {selected.biomarkers.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                            <td className="py-3.5 px-4 font-bold text-slate-900">{shown(item.analyte)}</td>
                            <td className="py-3.5 px-4 font-bold text-slate-800 tabular-nums">{shown(item.value)}</td>
                            <td className="py-3.5 px-4 text-slate-600 font-semibold">{shown(item.unit)}</td>
                            <td className="py-3.5 px-4 text-slate-500 font-semibold tabular-nums">{shown(item.refRange)}</td>
                            <td className="py-3.5 px-4 text-center">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full font-extrabold text-[10px] uppercase tracking-wide ${
                                  BIOMARKER_PILL[item.status] || 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {shown(item.status)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs font-semibold text-slate-500">
                    No values were read from this report.
                  </div>
                )
              )}

              {/* Text read from the file */}
              {selected.rawText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowText((v) => !v)}
                    className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {showText ? 'Hide text read from the file' : 'Show text read from the file'}
                  </button>
                  {showText && (
                    <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-700">
                      {selected.rawText}
                    </pre>
                  )}
                </div>
              )}

              <p className="text-[11px] font-semibold text-slate-400">
                Values come only from the file you uploaded. A status is shown only when the report prints a reference range.
              </p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}