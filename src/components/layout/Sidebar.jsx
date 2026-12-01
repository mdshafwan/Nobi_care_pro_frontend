import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  BarChart3,
  Receipt,
  UserCog,
  Activity,
  FileCheck2,
  ScanLine,
  LayoutDashboard,
  Stethoscope,
  Bot,
  Plus,
  Layers,
  MessageSquare,
  ShieldCheck,
  UserPlus,
  User,
  Ticket,
  ClipboardList
} from 'lucide-react';



// Role-specific navigation links for all 5 roles
const NAV_LINKS = {
  super_admin: [
    { name: 'Staff & Governance', path: '/super-admin-governance', icon: ShieldCheck },
    { name: 'Hospital Analytics', path: '/admin-analytics', icon: BarChart3 },
    { name: 'System Masters (Beds)', path: '/admin-masters', icon: Layers },
    { name: 'Financial Ledger', path: '/admin-ledger', icon: Receipt },
    { name: 'Care Team Directory', path: '/care-messages', icon: MessageSquare },
    { name: 'System Settings', path: '/profile-settings', icon: UserCog },
  ],
  admin: [
    { name: 'Hospital Analytics', path: '/admin-analytics', icon: BarChart3 },
    { name: 'Financial Ledger', path: '/admin-ledger', icon: Receipt },
    { name: 'System Masters', path: '/admin-masters', icon: Layers },
    { name: 'Care Team Chat', path: '/care-messages', icon: MessageSquare },
    { name: 'Settings & Profile', path: '/profile-settings', icon: UserCog },
  ],
  doctor: [
    { name: 'Doctor Dashboard', path: '/doctor-triage', icon: Activity },
    { name: 'OPD Consultation', path: '/doctor-consultation', icon: Stethoscope },
    { name: 'AI Approvals (E-Rx)', path: '/doctor-approvals', icon: FileCheck2 },
    { name: 'Clinical Assistant', path: '/ai-assistant', icon: Bot },
    { name: 'Patient Messages', path: '/care-messages', icon: MessageSquare },
    { name: 'Settings & Profile', path: '/profile-settings', icon: UserCog },
  ],
  receptionist: [
    { name: 'Reception & Intake', path: '/receptionist-desk', icon: UserPlus },
    { name: 'Booking Requests', path: '/receptionist-requests', icon: ClipboardList },
    { name: 'Billing', path: '/receptionist-billing', icon: Receipt },
    { name: 'Live Token Queue', path: '/patient-token', icon: Ticket },
    { name: 'Care Team Chat', path: '/care-messages', icon: MessageSquare },
    { name: 'Front Desk AI', path: '/ai-assistant', icon: Bot },
    { name: 'Profile & Settings', path: '/profile-settings', icon: UserCog },
  ],
  patient: [
    { name: 'Health Overview', path: '/patient-overview', icon: LayoutDashboard },
    { name: 'Live Token Queue', path: '/patient-token', icon: Ticket },
    { name: 'Symptom Checker', path: '/symptom-checker', icon: Stethoscope },
    { name: 'AI Clinical Assistant', path: '/ai-assistant', icon: Bot },
    { name: 'Lab Diagnostics OCR', path: '/lab-ocr', icon: ScanLine },
    { name: 'Care Team Chat', path: '/care-messages', icon: MessageSquare },
    { name: 'Settings & Profile', path: '/profile-settings', icon: UserCog },
  ]
};



export default function Sidebar() {
  const { user, activeRoleView } = useAuth();


  // Identity comes only from the live session (auth context / login payload).
  // No localStorage demo profiles and no hardcoded fallback names.
  const role = (activeRoleView || user?.role || 'patient').toLowerCase();
  const name = user?.name || user?.full_name || user?.fullName || 'User';
  const badge =
    user?.badgeId ||
    user?.staffOrMrnId ||
    user?.staff_or_mrn_id ||
    user?.mrn ||
    '—';
  const avatar = user?.avatar || null;


  const activeLinks = NAV_LINKS[role] || NAV_LINKS.patient;



  const getBadgeStyle = () => {
    switch (role) {
      case 'super_admin':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'admin':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'doctor':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'receptionist':
        return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
      default:
        return 'bg-red-500/15 text-red-300 border-red-500/30';
    }
  };



  const getWorkspaceTitle = () => {
    switch (role) {
      case 'super_admin':
        return 'Super Governance';
      case 'admin':
        return 'Administration';
      case 'doctor':
        return 'Clinical Workspace';
      case 'receptionist':
        return 'Front Desk Intake';
      default:
        return 'Patient Portal';
    }
  };



  const initials = (name || 'User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');



  return (
    <aside className="w-72 h-[calc(100vh-2rem)] my-4 ml-4 bg-[#0c1a30] text-slate-300 flex flex-col justify-between flex-shrink-0 rounded-[30px] border border-blue-900/30 shadow-2xl z-20 font-['Plus_Jakarta_Sans',sans-serif] antialiased overflow-hidden select-none">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Branding Header */}
        <div className="h-20 flex items-center px-6 gap-3.5 border-b border-blue-900/40 flex-shrink-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-600 flex items-center justify-center text-white shadow-xl shadow-red-600/30 font-bold flex-shrink-0">
            <Plus className="w-5 h-5 stroke-[3]" />
          </div>
          <div>
            <h1 className="text-base font-black text-white tracking-tight leading-tight">
              Nobi Care <span className="text-red-500">Pro</span>
            </h1>
            <p className="text-[10px] text-blue-300/80 uppercase tracking-widest font-extrabold mt-0.5">
              Agentic Clinical AI
            </p>
          </div>
        </div>



        {/* Active Workspace Status Tag */}
        <div className="px-6 py-2.5 bg-blue-950/40 border-b border-blue-900/30 flex items-center justify-between flex-shrink-0">
          <span className="text-[11px] font-extrabold text-blue-300/80 uppercase tracking-wider">
            Workspace
          </span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border uppercase tracking-wider ${getBadgeStyle()}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            {role.replace('_', ' ').toUpperCase()}
          </span>
        </div>



        {/* Navigation Items */}
        <nav className="px-3.5 py-4 space-y-1.5 overflow-y-auto flex-1 custom-scrollbar">
          <div className="px-3 pb-1.5 text-[10px] font-black text-blue-300/50 uppercase tracking-widest">
            {getWorkspaceTitle()}
          </div>



          {activeLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-[13px] font-bold transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-lg shadow-red-600/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] font-semibold'
                  }`
                }
              >
                <Icon className="w-4 h-4 flex-shrink-0 stroke-[2.2]" />
                <span className="truncate">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>



      {/* User Footer Profile Card */}
      <div className="p-3 m-3 rounded-2xl bg-blue-950/60 border border-blue-900/50 flex-shrink-0">
        <div className="flex items-center gap-3">
          {avatar ? (
            <img
              src={avatar}
              alt={name}
              className="w-9 h-9 rounded-full border border-blue-800/80 object-cover flex-shrink-0 shadow-sm"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-red-600 to-rose-600 text-white flex items-center justify-center font-black text-[11px] border border-white/20 flex-shrink-0 shadow-sm">
              {initials || <User className="w-4 h-4" />}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-black text-white truncate leading-tight">
              {name}
            </p>
            <p className="text-[11px] text-blue-300/80 font-semibold truncate mt-0.5 tracking-tight tabular-nums">
              {badge}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}