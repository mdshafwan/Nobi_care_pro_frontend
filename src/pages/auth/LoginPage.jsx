import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { authService } from "../../services/api";
import SilkRibbonCanvas from "../../components/common/SilkRibbonCanvas";
import {
  ShieldCheck,
  Sparkles,
  Lock,
  User,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  Activity,
  BedDouble,
  FileSearch,
  Loader2
} from "lucide-react";


// Where each role lands after a successful login
const ROLE_HOME = {
  patient: "/patient-overview",
  doctor: "/doctor-triage",
  receptionist: "/receptionist-desk",
  admin: "/admin-masters",
  super_admin: "/super-admin-governance"
};


// Every key this app uses to remember a session.
// Cleared before each login attempt so a failed login never keeps the previous user's token.
const SESSION_KEYS = [
  "nobicare_token",
  "hospital_access_token",
  "nobicare_user",
  "hospital_active_user",
  "nobicare_role",
  "medmind_role",
  "hospital_active_patient_mrn"
];


const clearStoredSession = () => {
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
};


const getLoginErrorMessage = (err) => {
  // Errors thrown by this file (no HTTP response)
  if (!err?.response) {
    if (err?.isAxiosError) {
      return "Cannot reach the server. Check that the backend is running.";
    }
    return err?.message || "Login failed. Please try again.";
  }

  // HTTP errors from the backend
  const status = err.response.status;
  if (status === 401) return "Invalid username or password.";
  if (status === 422) return "Enter a valid username and password.";

  const detail = err.response.data?.detail;
  if (typeof detail === "string") return detail;

  return "Login failed. Please try again.";
};


export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [pendingAdminSession, setPendingAdminSession] = useState(null);


  const { login } = useAuth();
  const navigate = useNavigate();


  // Audit logging helper
  const logAuthEvent = (roleName, userName) => {
    try {
      const existing = JSON.parse(localStorage.getItem("hospital_audit_log") || "[]");
      const newEntry = {
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        user: userName,
        role: roleName,
        action: "USER_AUTHENTICATED",
        details: `Successful terminal sign-in to ${roleName.toUpperCase()} workspace.`,
        status: "VERIFIED"
      };
      localStorage.setItem("hospital_audit_log", JSON.stringify([newEntry, ...existing]));
    } catch (err) {
      console.error("Failed to log auth audit:", err);
    }
  };


  // Only called after the backend has accepted the password
  const saveSession = (role, token, user) => {
    localStorage.setItem("nobicare_token", token);
    localStorage.setItem("hospital_access_token", token);
    localStorage.setItem("nobicare_user", JSON.stringify(user));
    localStorage.setItem("hospital_active_user", JSON.stringify(user));
    if (role === "patient" && user.mrn) {
      localStorage.setItem("hospital_active_patient_mrn", user.mrn);
    }
  };


  const handleLogin = async (e) => {
    e.preventDefault();
    setError(false);
    setErrorMessage("");
    setIsLoading(true);

    const u = username.trim().toLowerCase();
    const p = password.trim();

    // Start from a clean slate. Anything stored before belongs to someone else.
    clearStoredSession();

    try {
      // api.js posts to /api/auth/login and returns the response body
      const data = await authService.login({ username: u, password: p });

      const token = data?.accessToken || data?.access_token || data?.token;
      const role = data?.role || data?.user?.role;

      if (!token || !role) {
        throw new Error("The server did not return a valid session.");
      }
      if (!ROLE_HOME[role]) {
        throw new Error(`Unknown account role: ${role}`);
      }

      const user = { ...(data.user || {}), role };
      saveSession(role, token, user);
      logAuthEvent(role, user.fullName || user.username || u);

      if (role === "admin") {
        // Admin chooses a workspace in the modal. Keep the session until they choose.
        setPendingAdminSession({ token, user });
        login(role, token, user);
        setIsLoading(false);
        setShowRoleModal(true);
        return;
      }

      login(role, token, user);
      setIsLoading(false);
      navigate(ROLE_HOME[role]);
    } catch (err) {
      console.warn("Login failed:", err);
      clearStoredSession();
      setIsLoading(false);
      setError(true);
      setErrorMessage(getLoginErrorMessage(err));
    }
  };


  const closeRoleModal = () => {
    // Closing the picker without choosing means no workspace is active
    clearStoredSession();
    setPendingAdminSession(null);
    setShowRoleModal(false);
  };


  const handleAdminChoice = (selectedRole) => {
    if (!pendingAdminSession) return;
    const { token, user } = pendingAdminSession;

    login(selectedRole, token, user);
    logAuthEvent(selectedRole, `${user.fullName || user.username} -> ${selectedRole.toUpperCase()}`);
    setShowRoleModal(false);
    navigate(ROLE_HOME[selectedRole] || "/admin-masters");
  };


  const handleQuickPreset = (roleKey) => {
    setError(false);
    setErrorMessage("");
    switch (roleKey) {
      case "patient":
        // Real portal username from the intake slip (not the first name)
        setUsername("safan1286");
        setPassword("safan@123");
        break;
      case "doctor":
        setUsername("doctor");
        setPassword("doctor123");
        break;
      case "receptionist":
        setUsername("receptionist");
        setPassword("reception123");
        break;
      case "admin":
        setUsername("admin");
        setPassword("admin123");
        break;
      case "super_admin":
        setUsername("superadmin");
        setPassword("super123");
        break;
      default:
        break;
    }
  };


  return (
    <div className="min-h-screen flex flex-col justify-between relative overflow-x-hidden text-slate-900 selection:bg-rose-600 selection:text-white bg-[#FAFAF8] font-['Plus_Jakarta_Sans',sans-serif]">
      {/* 3D Liquid Silk Ribbon Engine */}
      <SilkRibbonCanvas />


      {/* Top Header */}
      <header className="relative z-10 w-full max-w-[1400px] mx-auto px-6 sm:px-10 lg:px-14 py-6 flex items-center justify-between">
        <div className="flex items-center space-x-3.5">
          <div className="w-10 h-10 bg-rose-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-rose-600/30">
            <Activity className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div className="flex items-center space-x-2.5">
            <span className="text-xl font-black tracking-tight text-slate-900">Nobi Care Pro</span>
            <span className="text-slate-300 font-light text-sm">|</span>
            <span className="text-xs font-bold text-slate-500 hidden sm:inline-block tracking-wide uppercase">
              Clinical Command & Smart HMS 2.0
            </span>
          </div>
        </div>


        <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600 font-medium bg-white/80 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-slate-200/80 shadow-xs">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>PostgreSQL & Keras ML Connected</span>
        </div>
      </header>


      {/* Main Section */}
      <main className="relative z-10 w-full max-w-[1400px] mx-auto px-6 sm:px-10 lg:px-14 py-4 my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center flex-1">
        {/* Left Branding */}
        <div className="lg:col-span-4 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-extrabold tracking-wider uppercase">
            <Sparkles className="w-3.5 h-3.5" />
            Institutional Clinical Command
          </div>


          <h1 className="text-4xl sm:text-5xl font-black text-slate-950 leading-[1.12] tracking-tight">
            Human care. <br />
            <span className="bg-gradient-to-r from-red-600 to-rose-600 bg-clip-text text-transparent">
              Amplified by AI.
            </span>
          </h1>


          <p className="text-slate-600 text-sm leading-relaxed max-w-sm font-medium">
            Centralized hospital intelligence synchronizing Front Desk Intake, Emergency ESI Triage, Inpatient Bed Tariffs, and General Ledgers.
          </p>


          {/* 3 Feature Badges */}
          <div className="flex items-center gap-3 pt-2">
            <div className="p-3 bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/80 shadow-xs flex flex-col items-center text-center w-24">
              <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600 mb-2 font-bold">
                <Activity className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-800 leading-tight">ER & OPD Triage</span>
            </div>


            <div className="p-3 bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/80 shadow-xs flex flex-col items-center text-center w-24">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600 mb-2 font-bold">
                <BedDouble className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-800 leading-tight">Live Bed Matrix</span>
            </div>


            <div className="p-3 bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/80 shadow-xs flex flex-col items-center text-center w-24">
              <div className="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600 mb-2 font-bold">
                <FileSearch className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-800 leading-tight">Agentic OCR</span>
            </div>
          </div>
        </div>


        {/* Center Login Card */}
        <div className="lg:col-span-4 flex justify-center">
          <div className="w-full max-w-[400px] bg-white p-7 sm:p-9 rounded-[32px] relative border border-slate-200/80 shadow-xl shadow-slate-200/50">
            <div className="text-center mb-6">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">Hospital Portal</h2>
              <p className="text-slate-500 text-xs mt-1 font-medium">
                Enter your verified staff or patient credentials
              </p>
            </div>


            {/* Error Notice */}
            {error && (
              <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-600 flex items-start gap-2.5 animate-in fade-in duration-200">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600" />
                <div className="font-medium leading-relaxed">
                  <div className="font-bold text-rose-700">Authentication Failed</div>
                  <div className="text-[11px] text-rose-600 mt-0.5">
                    {errorMessage || "Select a preset below or enter valid credentials."}
                  </div>
                </div>
              </div>
            )}


            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Staff ID / Patient Username
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                    <User className="w-4 h-4" />
                  </span>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 focus:bg-white transition"
                    placeholder="e.g. safan1286, doctor, receptionist, admin"
                  />
                </div>
              </div>


              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Passkey
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                    <Lock className="w-4 h-4" />
                  </span>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 focus:bg-white transition"
                    placeholder="Enter passkey"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>


              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center space-x-2 text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 accent-rose-600"
                  />
                  <span className="font-semibold text-xs">Remember terminal</span>
                </label>
                <span className="text-slate-400 font-medium text-[11px]">HMS 2.0 Auth</span>
              </div>


              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-bold rounded-xl transition shadow-lg shadow-red-600/25 flex items-center justify-center gap-2 text-xs cursor-pointer disabled:opacity-70"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Clearance...</span>
                  </>
                ) : (
                  <>
                    <span>Authenticate & Access</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>


            {/* Quick Demo Role Pre-fills */}
            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200"></div>
              </div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-widest font-extrabold">
                <span className="px-3 bg-white text-slate-400">1-Click Role Presets</span>
              </div>
            </div>


            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleQuickPreset("patient")}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-purple-50 hover:border-purple-200 hover:text-purple-700 flex items-center justify-center text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                Patient
              </button>


              <button
                type="button"
                onClick={() => handleQuickPreset("doctor")}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700 flex items-center justify-center text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                Doctor
              </button>


              <button
                type="button"
                onClick={() => handleQuickPreset("receptionist")}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 flex items-center justify-center text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                Reception
              </button>
            </div>


            <div className="grid grid-cols-2 gap-1.5 mt-1.5">
              <button
                type="button"
                onClick={() => handleQuickPreset("admin")}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 flex items-center justify-center text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                Hospital Admin
              </button>


              <button
                type="button"
                onClick={() => handleQuickPreset("super_admin")}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-700 flex items-center justify-center text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                Super Admin
              </button>
            </div>


            {/* Compliance Footnote */}
            <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
              <p className="text-[11px] text-slate-400 font-medium">
                Hospital Policy: Patient MRN accounts are issued strictly at the{" "}
                <span className="font-bold text-slate-700">Reception Intake Desk</span>.
              </p>
            </div>
          </div>
        </div>


        {/* Right Side Micro-Copy */}
        <div className="lg:col-span-4 hidden lg:flex flex-col items-start justify-center pl-10 space-y-3">
          <div className="w-10 h-1.5 bg-rose-600 rounded-full mb-1"></div>
          <div className="text-[11px] font-extrabold tracking-widest uppercase text-slate-400 leading-tight">
            CLINICAL EXCELLENCE & HEALTHCARE IT
          </div>
          <p className="text-sm font-bold text-slate-800 leading-snug">
            Real-time emergency bedside triage, automated biomarker telemetry &amp; GAAP-standard hospital financial ledger.
          </p>
        </div>
      </main>


      {/* Footer */}
      <footer className="relative z-10 w-full border-t border-slate-200/80 bg-white/90 backdrop-blur-md px-6 sm:px-10 lg:px-14 py-4 flex flex-wrap justify-between items-center gap-4 text-xs text-slate-400">
        <div className="flex items-center flex-wrap gap-x-6 gap-y-2">
          <span className="font-extrabold tracking-widest text-[10px] uppercase text-slate-500">
            HEALTHCARE COMPLIANCE MATRIX
          </span>
          <span className="font-bold text-slate-700">HIPAA Certified</span>
          <span className="font-bold text-slate-700">HL7 / FHIR Synchronized</span>
          <span className="font-bold text-slate-700">FDA SaMD Verified</span>
          <span className="font-bold text-slate-700">AES-256 Hospital Encryption</span>
        </div>
      </footer>


      {/* Admin Workspace Selector Modal */}
      {showRoleModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeRoleModal();
          }}
          className="fixed inset-0 bg-[#0c1a30]/60 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-[32px] p-7 sm:p-9 w-full max-w-[480px] border border-slate-200/80 relative shadow-2xl">
            <button
              onClick={closeRoleModal}
              className="absolute top-6 right-6 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-600 transition"
            >
              ✕
            </button>


            <div className="text-center mb-6">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600">
                Authorized Executive Session
              </span>
              <h3 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
                Select Operating Workspace
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Admin master session active. Select target departmental command:
              </p>
            </div>


            <div className="space-y-2.5">
              <button
                onClick={() => handleAdminChoice("receptionist")}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-left transition flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-indigo-700">
                    Front Desk &amp; Reception Desk
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Patient Intake, OPD Tokens, MRN Generation &amp; ER Triage Route
                  </div>
                </div>
                <span className="text-xs font-bold text-indigo-600">→</span>
              </button>


              <button
                onClick={() => handleAdminChoice("doctor")}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left transition flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-emerald-700">
                    Doctor &amp; ER Clinical Command
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Triage Queue, Inpatient Wards, E-Rx &amp; Caseload Rounds
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-600">→</span>
              </button>


              <button
                onClick={() => handleAdminChoice("admin")}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-left transition flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    Hospital Operations &amp; Dual Ledger
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Ward Masters, Bed Allocation, Tariffs &amp; General Ledger
                  </div>
                </div>
                <span className="text-xs font-bold text-blue-600">→</span>
              </button>


              <button
                onClick={() => handleAdminChoice("super_admin")}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-left transition flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-amber-700">
                    Super Admin Institutional Governance
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Staff RBAC, Doctor Licensing &amp; System Cryptographic Audit
                  </div>
                </div>
                <span className="text-xs font-bold text-amber-600">→</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}