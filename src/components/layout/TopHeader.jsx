import React, { useMemo } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ChevronRight, LogOut, User } from 'lucide-react';


// Route metadata for page titles and breadcrumbs
const ROUTE_METADATA = {
  '/patient-overview': {
    title: 'My Health Command',
    breadcrumbs: ['Patient Portal', 'Overview & Vitals']
  },
  '/patient-token': {
    title: 'Institutional OPD Token & Queue',
    breadcrumbs: ['Patient Portal', 'Live Token Status']
  },
  '/symptom-checker': {
    title: 'Clinical AI Differential Triage',
    breadcrumbs: ['Patient Portal', 'AI Symptom Analysis']
  },
  '/lab-ocr': {
    title: 'Biomarker OCR Diagnostic Ingestion',
    breadcrumbs: ['Patient Portal', 'Diagnostic Vision']
  },
  '/doctor-triage': {
    title: 'Emergency ER Triage & Caseload Queue',
    breadcrumbs: ['Clinical Command', 'ER & Wards']
  },
  '/doctor-consultation': {
    title: 'Clinical Encounter & SOAP Notes',
    breadcrumbs: ['Clinical Command', 'Tele-Consultation']
  },
  '/doctor-approvals': {
    title: 'Diagnostic Protocol & Lab Approvals',
    breadcrumbs: ['Clinical Governance', 'SaMD Approvals']
  },
  '/receptionist-desk': {
    title: 'Front Desk Patient Intake Desk',
    breadcrumbs: ['Front Desk', 'Intake & Registration']
  },
  '/receptionist-requests': {
    title: 'Patient Token & Triage Intake Requests',
    breadcrumbs: ['Front Desk', 'Pending Requests']
  },
  '/admin-analytics': {
    title: 'Institutional Clinical Analytics & Operations',
    breadcrumbs: ['Hospital Operations', 'Intelligence & Telemetry']
  },
  '/admin-masters': {
    title: 'Hospital Bed & Payment Masters',
    breadcrumbs: ['Hospital Operations', 'Resource Inventories']
  },
  '/admin-ledger': {
    title: 'Hospital Operational Ledger',
    breadcrumbs: ['Finance & Accounting', 'Dual-Entry Ledger']
  },
  '/super-admin-governance': {
    title: 'Staff & Role Governance Console',
    breadcrumbs: ['Institutional Command', 'RBAC Security Matrix']
  },
  '/care-messages': {
    title: 'Encrypted Care Messaging',
    breadcrumbs: ['Care Network', 'Encrypted Comms']
  },
  '/ai-assistant': {
    title: 'Agentic Clinical Copilot',
    breadcrumbs: ['Clinical Intelligence', 'RAG Copilot']
  },
  '/profile-settings': {
    title: 'Profile & Security Credentials',
    breadcrumbs: ['Account', 'Settings & Credentials']
  }
};


export default function TopHeader({ title: customTitle, breadcrumbs: customBreadcrumbs }) {
  const { user, activeRoleView, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();


  // Identity comes only from the live session (auth context / login payload).
  // No localStorage demo profiles and no hardcoded fallback names.
  const profile = useMemo(() => {
    const role = activeRoleView || user?.role || 'patient';
    const name = user?.name || user?.full_name || user?.fullName || 'User';
    const badge =
      user?.badgeId ||
      user?.staffOrMrnId ||
      user?.staff_or_mrn_id ||
      user?.mrn ||
      '—';
    const avatar = user?.avatar || null;

    return { name, role, badge, avatar };
  }, [user, activeRoleView]);


  // Compute dynamic title and breadcrumbs
  const routeMeta = useMemo(() => {
    return ROUTE_METADATA[location.pathname] || {
      title: 'Clinical Command Workspace',
      breadcrumbs: ['Nobi Care Pro', 'Command Center']
    };
  }, [location.pathname]);


  const activeTitle = customTitle || routeMeta.title;
  const activeBreadcrumbs =
    customBreadcrumbs && customBreadcrumbs.length > 0
      ? customBreadcrumbs
      : routeMeta.breadcrumbs;


  const handleSignOut = () => {
    try {
      if (logout) {
        logout();
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
    navigate('/login', { replace: true });
  };


  // Role badge styling
  const roleConfig = useMemo(() => {
    switch (profile.role) {
      case 'super_admin':
        return {
          label: 'Super Admin',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
          dotClass: 'bg-amber-500'
        };
      case 'doctor':
        return {
          label: 'Physician (MD)',
          badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          dotClass: 'bg-emerald-500'
        };
      case 'admin':
        return {
          label: 'Hospital Admin',
          badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
          dotClass: 'bg-blue-500'
        };
      case 'receptionist':
        return {
          label: 'Reception Desk',
          badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
          dotClass: 'bg-indigo-500'
        };
      case 'patient':
        return {
          label: 'Patient',
          badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
          dotClass: 'bg-rose-500'
        };
      default:
        return {
          label: 'Staff Member',
          badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
          dotClass: 'bg-slate-500'
        };
    }
  }, [profile.role]);


  // Initials for avatar fallback
  const initials = (profile.name || 'User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');


  return (
    <header className="h-20 bg-white border-b border-slate-200/80 flex items-center justify-between px-8 flex-shrink-0 z-10 shadow-xs antialiased font-sans">
      {/* Left: Breadcrumb and Page Title */}
      <div>
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 mb-0.5">
          {activeBreadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 stroke-[2.5]" />}
              <span className={idx === activeBreadcrumbs.length - 1 ? 'text-rose-600 font-extrabold' : 'text-slate-600 font-semibold'}>
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </div>
        <h1 className="text-xl font-black text-slate-950 tracking-tight leading-tight">
          {activeTitle}
        </h1>
      </div>


      {/* Right: Live Status, User Badge & Actions */}
      <div className="flex items-center gap-4">
        {/* Live Facility Health Indicator */}
        <div className="hidden lg:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Node Active</span>
          <span className="text-slate-300">|</span>
          <span className="text-[11px] tabular-nums font-semibold text-slate-500">256-Bit SSL</span>
        </div>


        {/* User Profile Info Badge */}
        <Link
          to="/profile-settings"
          className="flex items-center gap-3 p-1.5 rounded-2xl hover:bg-slate-50 border border-transparent hover:border-slate-200 transition group cursor-pointer"
          title="Open Profile Settings"
        >
          {profile.avatar ? (
            <img
              className="w-10 h-10 rounded-2xl object-cover border border-slate-200 shadow-xs group-hover:scale-105 transition"
              src={profile.avatar}
              alt={profile.name}
            />
          ) : (
            <div className="w-10 h-10 rounded-2xl bg-[#0c1a30] text-white flex items-center justify-center font-black text-xs border border-slate-200 shadow-xs group-hover:scale-105 transition">
              {initials || <User className="w-5 h-5 text-white" />}
            </div>
          )}


          <div className="hidden sm:block text-left">
            <p className="text-xs font-black text-slate-900 leading-tight group-hover:text-rose-600 transition">
              {profile.name}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${roleConfig.badgeClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${roleConfig.dotClass}`} />
                {roleConfig.label}
              </span>
              <span className="text-[10px] tabular-nums font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                {profile.badge}
              </span>
            </div>
          </div>
        </Link>


        <div className="h-8 w-[1px] bg-slate-200" />


        {/* Sign Out Button */}
        <button
          type="button"
          onClick={handleSignOut}
          className="text-xs text-slate-600 hover:text-rose-600 font-extrabold px-3 py-2 rounded-xl hover:bg-rose-50 transition flex items-center gap-1.5 cursor-pointer border border-transparent hover:border-rose-100"
          title="Sign Out of active terminal session"
        >
          <LogOut className="w-4 h-4 stroke-[2.5]" />
          <span className="hidden md:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
}