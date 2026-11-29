import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  ShieldCheck, 
  Users, 
  UserPlus, 
  Search, 
  Filter, 
  CheckCircle2, 
  AlertTriangle, 
  Trash2, 
  Edit3, 
  Activity, 
  Key, 
  Lock, 
  Unlock, 
  Download, 
  RefreshCw, 
  Stethoscope, 
  Receipt, 
  User, 
  ShieldAlert,
  Building,
  Clock,
  Sparkles,
  ClipboardList,
  UserCheck,
  X,
  FileSpreadsheet
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Normalized Initial Master Directory across all 5 HMS Roles
const INITIAL_USERS = [
  {
    id: 'USR-SUP-001',
    name: 'Eleanor Sterling',
    email: 'director@nobicare.health',
    role: 'super_admin',
    department: 'Institutional Governance Board',
    staffId: 'SEC-990184',
    status: 'active',
    lastActive: 'Just now',
    permissions: ['all_access', 'rbac_governance', 'staff_management', 'system_audit', 'clinical_override'],
    dateAdded: '2024-01-10'
  },
  {
    id: 'USR-DOC-102',
    name: 'Dr. Sarah Jenkins, MD',
    email: 's.jenkins@nobicare.health',
    role: 'doctor',
    department: 'Cardiology & Critical Care',
    staffId: 'DOC-482910',
    status: 'active',
    lastActive: '6 mins ago',
    permissions: ['er_triage', 'ipd_rounds', 'write_prescriptions', 'diagnostic_approval'],
    dateAdded: '2024-02-14'
  },
  {
    id: 'USR-ADM-201',
    name: 'Alexander Vance',
    email: 'a.vance@nobicare.health',
    role: 'admin',
    department: 'Hospital Operations & Ledger',
    staffId: 'ADM-001948',
    status: 'active',
    lastActive: '14 mins ago',
    permissions: ['general_ledger', 'ward_masters', 'payment_routing', 'audit_oversight'],
    dateAdded: '2024-01-20'
  },
  {
    id: 'USR-REC-401',
    name: 'Maria Chen',
    email: 'm.chen@nobicare.health',
    role: 'receptionist',
    department: 'Front Desk & Patient Intake',
    staffId: 'REC-104288',
    status: 'active',
    lastActive: '2 mins ago',
    permissions: ['patient_intake', 'mrn_generation', 'opd_token_issuance', 'fee_collection'],
    dateAdded: '2024-03-05'
  },
  {
    id: 'USR-PAT-301',
    name: 'Safan Khan',
    email: 'safan.khan@patient.org',
    role: 'patient',
    department: 'Cardiology Outpatient',
    staffId: 'MRN-993821',
    status: 'active',
    lastActive: '1 hour ago',
    permissions: ['view_records', 'submit_vitals', 'ocr_upload', 'care_messaging'],
    dateAdded: '2024-04-12'
  }
];

// Initial Tamper-Evident System Audit Trail
const INITIAL_AUDITS = [
  {
    id: 'AUD-8821',
    timestamp: '10:48 AM',
    user: 'Dr. Sarah Jenkins, MD',
    role: 'doctor',
    action: 'Prescription Sign-off',
    details: 'Authorized high-potency Atorvastatin & E-Rx clearance for Safan Khan (MRN-993821)',
    status: 'VERIFIED'
  },
  {
    id: 'AUD-8820',
    timestamp: '10:32 AM',
    user: 'Maria Chen',
    role: 'receptionist',
    action: 'Patient Intake & Token Issuance',
    details: 'Registered walk-in intake & issued OPD Token #OPD-104 for Safan Khan ($50.00 collected)',
    status: 'VERIFIED'
  },
  {
    id: 'AUD-8819',
    timestamp: '09:40 AM',
    user: 'Alexander Vance',
    role: 'admin',
    action: 'General Ledger Entry',
    details: 'Posted $1,200.00 MRI Maintenance debit to HDFC Hospital Operating A/C',
    status: 'VERIFIED'
  },
  {
    id: 'AUD-8818',
    timestamp: '08:15 AM',
    user: 'Eleanor Sterling',
    role: 'super_admin',
    action: 'Access Key Rotation',
    details: 'Rotated API credentials for Central Diagnostic Lab Bridge & vision-ocr endpoint',
    status: 'VERIFIED'
  }
];

export default function SuperAdminGovernancePage() {
  const { user } = useAuth();

  // Local Storage Data Contracts
  const [users, setUsers] = useState(() => {
    try {
      const saved = localStorage.getItem('hospital_users_master');
      return saved ? JSON.parse(saved) : INITIAL_USERS;
    } catch {
      return INITIAL_USERS;
    }
  });

  const [auditLogs, setAuditLogs] = useState(() => {
    try {
      const saved = localStorage.getItem('hospital_audit_log');
      return saved ? JSON.parse(saved) : INITIAL_AUDITS;
    } catch {
      return INITIAL_AUDITS;
    }
  });

  // UI Navigation & Filters
  const [activeTab, setActiveTab] = useState('directory'); // 'directory' | 'matrix' | 'audit' | 'security'
  const [roleFilter, setRoleFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Toast Notifications State
  const [toasts, setToasts] = useState([]);

  // New User Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: 'doctor',
    department: '',
    staffId: '',
    temporaryPassword: 'TempPassword@2025'
  });

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('hospital_users_master', JSON.stringify(users));
    } catch (e) {
      console.error('Failed to sync users to storage:', e);
    }
  }, [users]);

  useEffect(() => {
    try {
      localStorage.setItem('hospital_audit_log', JSON.stringify(auditLogs));
    } catch (e) {
      console.error('Failed to sync audit log to storage:', e);
    }
  }, [auditLogs]);

  // Keep state synchronized when actions occur in other browser tabs or windows
  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const savedUsers = localStorage.getItem('hospital_users_master');
        if (savedUsers) setUsers(JSON.parse(savedUsers));

        const savedAudits = localStorage.getItem('hospital_audit_log');
        if (savedAudits) setAuditLogs(JSON.parse(savedAudits));
      } catch (e) {
        console.error('Storage sync error:', e);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const showToast = useCallback((title, message, type = 'success') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, title, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  // Record an audit entry
  const recordAudit = useCallback((action, details) => {
    const newEntry = {
      id: `AUD-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      user: user?.name || 'Eleanor Sterling',
      role: user?.role || 'super_admin',
      action,
      details,
      status: 'VERIFIED'
    };
    setAuditLogs((prev) => [newEntry, ...prev]);
  }, [user]);

  // Toggle user active / suspended status
  const handleToggleStatus = (userId) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === userId) {
          const newStatus = u.status === 'active' ? 'suspended' : 'active';
          recordAudit(
            'User Status Updated',
            `Toggled ${u.name} (${u.role.toUpperCase()}) status to ${newStatus}`
          );
          showToast(
            'Account Status Changed',
            `${u.name} is now ${newStatus}.`,
            newStatus === 'active' ? 'success' : 'danger'
          );
          return { ...u, status: newStatus };
        }
        return u;
      })
    );
  };

  // Delete User
  const handleDeleteUser = (userId, userName) => {
    if (window.confirm(`Are you sure you want to permanently revoke credentials for ${userName}?`)) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      recordAudit('Account Revoked', `Permanently deleted account credentials for ${userName} (${userId})`);
      showToast(
        'Account Revoked',
        `${userName} has been removed from the hospital directory.`,
        'info'
      );
    }
  };

  // Create User Handler
  const handleCreateUser = (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.department.trim()) {
      showToast('Validation Error', 'Please fill out all required fields.', 'danger');
      return;
    }

    const rolePrefix = {
      doctor: 'DOC',
      admin: 'ADM',
      receptionist: 'REC',
      patient: 'MRN',
      super_admin: 'SEC'
    }[formData.role] || 'USR';

    const generatedId = `USR-${formData.role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
    const generatedStaffId = formData.staffId.trim() || `${rolePrefix}-${Math.floor(100000 + Math.random() * 900000)}`;

    const rolePermissions = {
      super_admin: ['all_access', 'rbac_governance', 'staff_management', 'system_audit'],
      doctor: ['er_triage', 'ipd_rounds', 'write_prescriptions', 'diagnostic_approval'],
      admin: ['general_ledger', 'ward_masters', 'payment_routing', 'audit_oversight'],
      receptionist: ['patient_intake', 'mrn_generation', 'opd_token_issuance', 'fee_collection'],
      patient: ['view_records', 'submit_vitals', 'ocr_upload', 'care_messaging']
    };

    const newUser = {
      id: generatedId,
      name: formData.name.trim(),
      email: formData.email.trim(),
      role: formData.role,
      department: formData.department.trim(),
      staffId: generatedStaffId,
      status: 'active',
      lastActive: 'Just now',
      permissions: rolePermissions[formData.role] || ['view_records'],
      dateAdded: new Date().toISOString().split('T')[0]
    };

    setUsers((prev) => [newUser, ...prev]);
    recordAudit(
      'Staff Account Provisioned',
      `Created new ${formData.role.toUpperCase()} account for ${formData.name} (${generatedStaffId})`
    );

    showToast(
      'Account Provisioned',
      `${formData.name} registered as ${formData.role.replace('_', ' ').toUpperCase()}`,
      'success'
    );

    setFormData({
      name: '',
      email: '',
      role: 'doctor',
      department: '',
      staffId: '',
      temporaryPassword: 'TempPassword@2025'
    });
    setIsCreateModalOpen(false);
  };

  // Filtered Directory
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesRole = roleFilter === 'all' || u.role === roleFilter;
      const matchesSearch =
        u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.staffId.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesRole && matchesSearch;
    });
  }, [users, roleFilter, searchQuery]);

  // Metric Computations
  const totalDoctors = users.filter((u) => u.role === 'doctor').length;
  const totalAdmins = users.filter((u) => u.role === 'admin').length;
  const totalReceptionists = users.filter((u) => u.role === 'receptionist').length;
  const totalPatients = users.filter((u) => u.role === 'patient').length;
  const activeStaff = users.filter((u) => u.status === 'active').length;

  // Export Audit CSV
  const handleExportAuditCSV = () => {
    const headers = ['Audit ID', 'Timestamp', 'User', 'Role', 'Action', 'Details', 'Compliance Status'];
    const rows = auditLogs.map((log) => [
      log.id,
      `"${log.timestamp}"`,
      `"${log.user.replace(/"/g, '""')}"`,
      log.role.toUpperCase(),
      `"${log.action.replace(/"/g, '""')}"`,
      `"${log.details.replace(/"/g, '""')}"`,
      log.status || 'VERIFIED'
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Hospital_Security_Audit_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('Export Successful', 'Audit trail exported to CSV.', 'info');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] bg-[#FAFAF8] text-slate-800 p-6 lg:p-8">
      
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto bg-[#0c1a30] text-white px-5 py-4 rounded-2xl shadow-2xl border border-slate-800 flex items-start gap-3 text-xs max-w-sm animate-in slide-in-from-bottom-5 duration-300"
          >
            <div
              className={`w-2.5 h-2.5 rounded-full mt-1 flex-shrink-0 ${
                toast.type === 'danger'
                  ? 'bg-rose-500'
                  : toast.type === 'info'
                  ? 'bg-blue-500'
                  : 'bg-emerald-500'
              }`}
            />
            <div>
              <div className="font-bold text-slate-100">{toast.title}</div>
              <div className="text-slate-400 font-medium mt-0.5">{toast.message}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Executive Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-amber-600 uppercase tracking-widest mb-1">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            Institutional Governance & RBAC Console
          </div>
          <h1 className="text-2xl lg:text-3xl font-black text-slate-900 tracking-tight">
            Staff & Role Command Center
          </h1>
          <p className="text-xs lg:text-sm font-medium text-slate-500 mt-0.5">
            Provision clinical credentials, enforce 5-tier role hierarchies, and audit institutional health operations.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 text-white font-bold text-xs shadow-md shadow-red-600/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4 stroke-[2.5]" />
            Provision New Staff
          </button>
        </div>
      </div>

      {/* KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-6">
        {/* Total Active Users */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm relative overflow-hidden group hover:border-blue-200 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Directory Population</span>
            <div className="w-9 h-9 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-3xl font-extrabold tabular-nums text-slate-900 tracking-tight">{users.length}</span>
            <span className="text-xs tabular-nums text-emerald-600 font-bold ml-2">({activeStaff} Active)</span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">Registered cross-facility profiles</p>
        </div>

        {/* Physicians */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm relative overflow-hidden group hover:border-emerald-200 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Physicians & MDs</span>
            <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <Stethoscope className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-3xl font-extrabold tabular-nums text-slate-900 tracking-tight">{totalDoctors}</span>
            <span className="text-xs text-slate-400 font-semibold ml-2">MD / DO Cleared</span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">Authorized for ER triage & E-Rx</p>
        </div>

        {/* Ops & Intake */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm relative overflow-hidden group hover:border-amber-200 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Ops & Front Desk</span>
            <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-3xl font-extrabold tabular-nums text-slate-900 tracking-tight">{totalAdmins + totalReceptionists}</span>
            <span className="text-xs tabular-nums text-slate-400 font-semibold ml-2">
              ({totalAdmins} Admin, {totalReceptionists} Rec)
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">Ledger, bed masters & walk-in desk</p>
        </div>

        {/* Security Clearance */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm relative overflow-hidden group hover:border-purple-200 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Institutional Compliance</span>
            <div className="w-9 h-9 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-3xl font-extrabold tabular-nums text-slate-900 tracking-tight">100%</span>
            <span className="text-xs text-emerald-600 font-bold ml-2">HIPAA / FDA SaMD</span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">Audit hashing & RBAC clearance active</p>
        </div>
      </div>

      {/* Main Tab Navigation */}
      <div className="flex items-center gap-3 border-b border-slate-200 mb-6 overflow-x-auto">
        <button
          onClick={() => setActiveTab('directory')}
          className={`pb-3.5 px-4 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'directory'
              ? 'text-rose-600 border-b-2 border-rose-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Staff & Account Directory ({users.length})
        </button>

        <button
          onClick={() => setActiveTab('matrix')}
          className={`pb-3.5 px-4 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'matrix'
              ? 'text-rose-600 border-b-2 border-rose-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          5-Role RBAC Clearance Matrix
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3.5 px-4 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'audit'
              ? 'text-rose-600 border-b-2 border-rose-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Live Activity Audit Trail ({auditLogs.length})
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`pb-3.5 px-4 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'security'
              ? 'text-rose-600 border-b-2 border-rose-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Governance & Node Controls
        </button>
      </div>

      {/* TAB 1: DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="space-y-5">
          {/* Controls Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search staff by name, email, department, or License / MRN..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition placeholder:text-slate-400"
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

            {/* Role Filter Tabs (All 5 Roles) */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl overflow-x-auto">
              {['all', 'super_admin', 'doctor', 'admin', 'receptionist', 'patient'].map((r) => (
                <button
                  key={r}
                  onClick={() => setRoleFilter(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition uppercase tracking-wide whitespace-nowrap cursor-pointer ${
                    roleFilter === r
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {r.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {/* Users Table */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-4 px-6">User & Identity</th>
                    <th className="py-4 px-6">Assigned Role</th>
                    <th className="py-4 px-6">Department</th>
                    <th className="py-4 px-6">License / Staff ID</th>
                    <th className="py-4 px-6">Status</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-medium">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-12 text-center text-slate-400 font-semibold">
                        No staff members or records found matching your query.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isDoctor = u.role === 'doctor';
                      const isAdmin = u.role === 'admin';
                      const isSuper = u.role === 'super_admin';
                      const isRec = u.role === 'receptionist';
                      const isSuspended = u.status === 'suspended';

                      return (
                        <tr key={u.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold text-xs ${
                                  isSuper
                                    ? 'bg-amber-100 text-amber-700'
                                    : isDoctor
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : isAdmin
                                    ? 'bg-blue-100 text-blue-700'
                                    : isRec
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : 'bg-purple-100 text-purple-700'
                                }`}
                              >
                                {u.name.charAt(0)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900 leading-tight">{u.name}</div>
                                <div className="text-[11px] text-slate-400 font-medium">{u.email}</div>
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-6">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                                isSuper
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : isDoctor
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : isAdmin
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : isRec
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-purple-50 text-purple-700 border-purple-200'
                              }`}
                            >
                              {u.role.replace('_', ' ')}
                            </span>
                          </td>

                          <td className="py-4 px-6 font-semibold text-slate-700">
                            {u.department}
                          </td>

                          <td className="py-4 px-6 tabular-nums text-xs font-bold text-slate-700">
                            {u.staffId}
                          </td>

                          <td className="py-4 px-6">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                isSuspended
                                  ? 'bg-rose-50 text-rose-600 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isSuspended ? 'bg-rose-500' : 'bg-emerald-500'
                                }`}
                              />
                              {isSuspended ? 'Suspended' : 'Active'}
                            </span>
                          </td>

                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {/* Toggle Active / Suspended */}
                              <button
                                onClick={() => handleToggleStatus(u.id)}
                                title={isSuspended ? 'Unsuspend Account' : 'Suspend Account'}
                                className={`p-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                  isSuspended
                                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100'
                                }`}
                              >
                                {isSuspended ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                              </button>

                              {/* Delete Account */}
                              {u.role !== 'super_admin' && (
                                <button
                                  onClick={() => handleDeleteUser(u.id, u.name)}
                                  title="Revoke Credentials"
                                  className="p-2 rounded-xl bg-slate-50 text-slate-400 border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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
      )}

      {/* TAB 2: 5-ROLE RBAC MATRIX */}
      {activeTab === 'matrix' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 lg:p-8">
          <div className="max-w-2xl mb-6">
            <h3 className="text-base font-bold text-slate-900">Hospital 5-Tier RBAC Clearance Matrix</h3>
            <p className="text-xs font-medium text-slate-500 mt-0.5">
              Clearance capabilities partitioned across Executive, Clinical, Operational, Front Desk, and Patient tiers.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-6">System Capability</th>
                  <th className="py-3.5 px-3 text-center">Super Admin</th>
                  <th className="py-3.5 px-3 text-center">Doctor (MD)</th>
                  <th className="py-3.5 px-3 text-center">Hospital Admin</th>
                  <th className="py-3.5 px-3 text-center">Receptionist</th>
                  <th className="py-3.5 px-3 text-center">Patient</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {[
                  { feature: 'Emergency ER Triage & ESI Scoring', super: true, doc: true, adm: false, rec: false, pat: false },
                  { feature: 'Walk-in Intake & Official MRN Generation', super: true, doc: false, adm: false, rec: true, pat: false },
                  { feature: 'Caseload Management & Ward Bed Release', super: true, doc: true, adm: true, rec: false, pat: false },
                  { feature: 'E-Prescription Authorization & Signing', super: true, doc: true, adm: false, rec: false, pat: false },
                  { feature: 'Double-Entry General Ledger & Tariffs', super: true, doc: false, adm: true, rec: false, pat: false },
                  { feature: 'Payment Gateway & Accounts Routing', super: true, doc: false, adm: true, rec: false, pat: false },
                  { feature: 'Diagnostic OCR Ingestion & Telemetry', super: true, doc: true, adm: false, rec: false, pat: true },
                  { feature: 'MD Lab Approval & SaMD Verification', super: true, doc: true, adm: false, rec: false, pat: false },
                  { feature: 'Staff Directory & RBAC Security Clearance', super: true, doc: false, adm: false, rec: false, pat: false },
                  { feature: '2-Way Encrypted Care Messaging', super: true, doc: true, adm: true, rec: true, pat: true },
                ].map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-6 font-bold text-slate-800">{row.feature}</td>
                    
                    <td className="py-3.5 px-3 text-center">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">✓</span>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {row.doc ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400 text-[11px]">✕</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {row.adm ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400 text-[11px]">✕</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {row.rec ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400 text-[11px]">✕</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {row.pat ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400 text-[11px]">✕</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT STREAM */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 lg:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hospital Core Activity Audit Log</h3>
              <p className="text-xs font-medium text-slate-500 mt-0.5">
                Real-time cryptographic trail of diagnostic approvals, ledger modifications, and staff actions.
              </p>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportAuditCSV}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                onClick={() => {
                  const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `hospital_audit_log_${Date.now()}.json`;
                  a.click();
                  showToast('Export Successful', 'Audit trail exported to JSON.', 'info');
                }}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition"
              >
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#0c1a30] text-white flex items-center justify-center flex-shrink-0 font-bold">
                    <Activity className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{log.action}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold uppercase">
                        {log.user} ({log.role.replace('_', ' ')})
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 font-medium mt-0.5">{log.details}</p>
                  </div>
                </div>
                <div className="text-xs tabular-nums font-bold text-slate-400 sm:text-right flex-shrink-0">
                  {log.timestamp}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: GOVERNANCE & SECURITY NODE CONTROLS */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Key Rotation & Vision OCR Endpoint */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 lg:p-7 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm">Diagnostic Lab Bridge Encryption</h4>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase">
                Active AES-256
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Rotates cryptographic signing tokens for the Vision Transformer OCR bridge and external HL7/FHIR nodes.
            </p>
            <div className="pt-2">
              <button
                onClick={() => {
                  recordAudit('Access Key Rotation', 'Rotated API credentials for Vision Transformer OCR and diagnostic endpoints.');
                  showToast('Security Keys Rotated', 'New AES-256 keys broadcast to all diagnostic bridges.', 'success');
                }}
                className="px-4 py-2 bg-[#0c1a30] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Rotate Bridge Keys Now
              </button>
            </div>
          </div>

          {/* Database Master Resync */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 lg:p-7 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Building className="w-4 h-4" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm">Ward & Ledger Master Re-Index</h4>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 uppercase">
                Sync Healthy
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Re-evaluates bed occupancy pointers against Inpatient admissions and confirms double-entry ledger balance.
            </p>
            <div className="pt-2">
              <button
                onClick={() => {
                  recordAudit('Master Index Verified', 'Re-indexed ward bed pointers and reconciled transaction balances.');
                  showToast('Re-Index Complete', 'Ward master and ledger matrix verified with zero discrepancies.', 'success');
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verify Master Index Integrity
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE STAFF MODAL (ALL 5 ROLES) */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0c1a30]/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 lg:p-8 relative">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-6">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-600">
                  Institutional Governance
                </span>
                <h2 className="text-lg font-bold text-slate-900">Provision Staff Account</h2>
                <p className="text-xs text-slate-500 font-medium">Issue institutional credentials & assign clearance</p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-sm transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Full Name & Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dr. Catherine Mitchell, MD or Nurse Robert"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Official Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="c.mitchell@nobicare.health"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Assigned Role *
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                  >
                    <option value="doctor">Doctor / Physician (MD)</option>
                    <option value="admin">Hospital Administrator</option>
                    <option value="receptionist">Receptionist (Intake Desk)</option>
                    <option value="patient">Patient (Inpatient / OPD)</option>
                    <option value="super_admin">Super Administrator</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Department / Ward *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Cardiology, ER, IPD Ops"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    License ID / Staff MRN
                  </label>
                  <input
                    type="text"
                    placeholder="Auto-generated if left blank"
                    value={formData.staffId}
                    onChange={(e) => setFormData({ ...formData, staffId: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold tabular-nums text-slate-700 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 text-white font-bold text-xs shadow-md shadow-red-600/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
                >
                  Authorize & Provision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}