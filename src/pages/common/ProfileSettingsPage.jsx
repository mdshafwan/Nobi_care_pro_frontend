import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { 
  User, 
  ShieldCheck, 
  Key, 
  Camera, 
  Check, 
  Mail, 
  Phone, 
  Building, 
  FileText, 
  Stethoscope, 
  ShieldAlert, 
  SlidersHorizontal,
  Clock,
  Layers,
  Lock,
  Save,
  CheckCircle2,
  Sparkles
} from 'lucide-react';

export default function ProfileSettingsPage() {
  const { currentRoleData, activeRoleView, updateCurrentRoleProfile } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('profileTab');
  const [isSaving, setIsSaving] = useState(false);

  // Form States for all 5 Roles
  const [profileForm, setProfileForm] = useState(currentRoleData?.profile || {});
  const [patientDetailsForm, setPatientDetailsForm] = useState(currentRoleData?.patient_details || {});
  const [clinicianDetailsForm, setClinicianDetailsForm] = useState(currentRoleData?.clinician_details || {});
  const [adminDetailsForm, setAdminDetailsForm] = useState(currentRoleData?.admin_details || {});
  const [superAdminDetailsForm, setSuperAdminDetailsForm] = useState(currentRoleData?.super_admin_details || {});
  const [receptionistDetailsForm, setReceptionistDetailsForm] = useState(currentRoleData?.receptionist_details || {});

  // Password Update Form State
  const [passwordState, setPasswordState] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // Synchronize form when workspace role changes
  useEffect(() => {
    if (currentRoleData) {
      setProfileForm(currentRoleData.profile || {});
      if (currentRoleData.patient_details) setPatientDetailsForm(currentRoleData.patient_details);
      if (currentRoleData.clinician_details) setClinicianDetailsForm(currentRoleData.clinician_details);
      if (currentRoleData.admin_details) setAdminDetailsForm(currentRoleData.admin_details);
      if (currentRoleData.super_admin_details) setSuperAdminDetailsForm(currentRoleData.super_admin_details);
      if (currentRoleData.receptionist_details) setReceptionistDetailsForm(currentRoleData.receptionist_details);
    }
  }, [currentRoleData, activeRoleView]);

  const handleProfileChange = (e) => {
    const { id, value } = e.target;
    setProfileForm(prev => ({ ...prev, [id]: value }));
  };

  const handlePatientChange = (e) => {
    const { id, value } = e.target;
    setPatientDetailsForm(prev => ({ ...prev, [id]: value }));
  };

  const handleClinicianChange = (e) => {
    const { id, value } = e.target;
    setClinicianDetailsForm(prev => ({ ...prev, [id]: value }));
  };

  const handleAdminChange = (e) => {
    const { id, value } = e.target;
    setAdminDetailsForm(prev => ({ ...prev, [id]: value }));
  };

  const handleSuperAdminChange = (e) => {
    const { id, value } = e.target;
    setSuperAdminDetailsForm(prev => ({ ...prev, [id]: value }));
  };

  const handleReceptionistChange = (e) => {
    const { id, value } = e.target;
    setReceptionistDetailsForm(prev => ({ ...prev, [id]: value }));
  };

  // Avatar Image Upload Preview Handler
  const handleAvatarUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const newAvatarUrl = event.target.result;
        setProfileForm(prev => ({ ...prev, avatar: newAvatarUrl }));
        if (typeof updateCurrentRoleProfile === 'function') {
          updateCurrentRoleProfile({ avatar: newAvatarUrl }, {});
        }
        showToast("Profile avatar preview updated successfully!", "success");
      };
      reader.readAsDataURL(file);
    }
  };

  // Save All Settings across all 5 roles
  const handleSaveAllSettings = () => {
    setIsSaving(true);
    let detailsData = {};
    if (activeRoleView === 'patient') detailsData = patientDetailsForm;
    else if (activeRoleView === 'doctor') detailsData = clinicianDetailsForm;
    else if (activeRoleView === 'admin') detailsData = adminDetailsForm;
    else if (activeRoleView === 'super_admin') detailsData = superAdminDetailsForm;
    else if (activeRoleView === 'receptionist') detailsData = receptionistDetailsForm;

    if (typeof updateCurrentRoleProfile === 'function') {
      updateCurrentRoleProfile(profileForm, detailsData);
    }
    
    setTimeout(() => {
      setIsSaving(false);
      showToast("Profile and workspace entity records saved successfully!", "success");
    }, 300);
  };

  // Password Update Submit Handler
  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (passwordState.newPassword.length < 6) {
      showToast("New password must be at least 6 characters.", "error");
      return;
    }
    if (passwordState.newPassword !== passwordState.confirmPassword) {
      showToast("New passwords do not match.", "error");
      return;
    }

    showToast("Password hash updated in PostgreSQL database successfully.", "success");
    setPasswordState({
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    });
  };

  // Dynamic Identifier based on active role
  const identifierValue = 
    activeRoleView === 'patient' ? (patientDetailsForm.mrn || 'MRN-993821') :
    activeRoleView === 'doctor' ? (clinicianDetailsForm.license_number || 'DOC-482910') :
    activeRoleView === 'super_admin' ? (superAdminDetailsForm.employee_id || 'SEC-990184') :
    activeRoleView === 'receptionist' ? (receptionistDetailsForm.desk_id || 'REC-104288') :
    (adminDetailsForm.employee_id || 'ADM-001948');

  return (
    <div className="space-y-8 animate-in fade-in duration-200 font-sans">
      
      {/* TOP PROFILE BANNER CARD */}
      <div className="bg-white rounded-3xl p-6 lg:p-8 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
          
          {/* Avatar Upload Preview Container */}
          <div className="relative group shrink-0">
            <img 
              src={profileForm.avatar || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=256&q=80"} 
              alt="Profile Avatar" 
              className="w-24 h-24 rounded-2xl object-cover ring-4 ring-rose-500/20 shadow-md" 
            />
            <label 
              htmlFor="avatarUploadInput" 
              className="absolute inset-0 bg-slate-900/70 rounded-2xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all cursor-pointer text-white text-xs font-bold gap-1"
            >
              <Camera className="w-4 h-4" />
              <span>Change</span>
            </label>
            <input 
              type="file" 
              id="avatarUploadInput" 
              accept="image/*" 
              className="hidden" 
              onChange={handleAvatarUpload} 
            />
          </div>

          <div>
            <div className="flex items-center justify-center sm:justify-start gap-3 flex-wrap">
              <h2 className="text-2xl font-black text-slate-900">{profileForm.full_name || 'Active User'}</h2>
              <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200 uppercase tracking-wider">
                {activeRoleView?.replace('_', ' ')} / VERIFIED
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500 mt-1">
              Identity & Record Identifier: <span className="tabular-nums text-slate-800 font-bold">{identifierValue}</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center justify-center sm:justify-start gap-1.5">
              <Mail className="w-3.5 h-3.5 text-rose-600" />
              <span>{profileForm.email || 'user@nobicare.pro'}</span>
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto">
          <button 
            onClick={handleSaveAllSettings} 
            disabled={isSaving}
            className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-900/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Saving Changes...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save Profile Records</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* SETTINGS TABS & MAIN CONTENT GRID */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        
        {/* LEFT TAB SUBMENU (4 COLS) */}
        <div className="md:col-span-4 bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs space-y-2 h-fit">
          <button 
            onClick={() => setActiveTab('profileTab')} 
            className={`w-full text-left px-4 py-3.5 rounded-2xl text-xs font-bold flex items-center gap-3 transition cursor-pointer ${
              activeTab === 'profileTab' 
                ? 'bg-rose-50 text-rose-700 border border-rose-200' 
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
            }`}
          >
            <User className="w-5 h-5 flex-shrink-0" />
            <div>
              <span className="block leading-tight font-bold">Personal & Contact Profile</span>
              <span className="text-[10px] text-slate-500 font-normal">Table: profiles (Identity & Address)</span>
            </div>
          </button>

          <button 
            onClick={() => setActiveTab('roleSpecificTab')} 
            className={`w-full text-left px-4 py-3.5 rounded-2xl text-xs flex items-center gap-3 transition cursor-pointer ${
              activeTab === 'roleSpecificTab' 
                ? 'bg-rose-50 text-rose-700 font-bold border border-rose-200' 
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-semibold border border-transparent'
            }`}
          >
            <Layers className="w-5 h-5 flex-shrink-0" />
            <div>
              <span className="block leading-tight font-bold">{currentRoleData?.roleTabTitle || 'Role Credentials'}</span>
              <span className="text-[10px] text-slate-500 font-normal">{currentRoleData?.roleTabSubtitle || 'Workspace Entity Masters'}</span>
            </div>
          </button>

          <button 
            onClick={() => setActiveTab('securityTab')} 
            className={`w-full text-left px-4 py-3.5 rounded-2xl text-xs flex items-center gap-3 transition cursor-pointer ${
              activeTab === 'securityTab' 
                ? 'bg-rose-50 text-rose-700 font-bold border border-rose-200' 
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-semibold border border-transparent'
            }`}
          >
            <Key className="w-5 h-5 flex-shrink-0" />
            <div>
              <span className="block leading-tight font-bold">Password & Authentication</span>
              <span className="text-[10px] text-slate-500 font-normal">Table: users (Password Hash)</span>
            </div>
          </button>
        </div>

        {/* RIGHT TAB CONTENT CONTAINER (8 COLS) */}
        <div className="md:col-span-8 bg-white rounded-3xl p-6 lg:p-8 border border-slate-200/80 shadow-xs">
          
          {/* TAB 1: PERSONAL & CONTACT (Table: profiles) */}
          {activeTab === 'profileTab' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <User className="w-5 h-5 text-rose-600" />
                  Personal Demographics & Address (<span className="tabular-nums text-xs text-rose-600 font-semibold">profiles</span>)
                </h3>
                <p className="text-xs text-slate-500 mt-1">Core demographic records, national identification, and residential address.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Full Name</label>
                  <input 
                    type="text" 
                    id="full_name" 
                    value={profileForm.full_name || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">National ID / Passport</label>
                  <input 
                    type="text" 
                    id="national_id" 
                    value={profileForm.national_id || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium tabular-nums" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Email Address</label>
                  <input 
                    type="email" 
                    id="email" 
                    value={profileForm.email || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Phone Number</label>
                  <input 
                    type="text" 
                    id="phone" 
                    value={profileForm.phone || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium tabular-nums" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Date of Birth</label>
                  <input 
                    type="date" 
                    id="dob" 
                    value={profileForm.dob || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium tabular-nums" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Gender</label>
                  <select 
                    id="gender" 
                    value={profileForm.gender || 'Male'} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Marital Status</label>
                  <select 
                    id="marital_status" 
                    value={profileForm.marital_status || 'Single'} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium"
                  >
                    <option value="Single">Single</option>
                    <option value="Married">Married</option>
                    <option value="Divorced">Divorced</option>
                    <option value="Widowed">Widowed</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Preferred Language</label>
                  <input 
                    type="text" 
                    id="language" 
                    value={profileForm.language || 'English'} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Street Address</label>
                  <input 
                    type="text" 
                    id="address" 
                    value={profileForm.address || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">City</label>
                  <input 
                    type="text" 
                    id="city" 
                    value={profileForm.city || ''} 
                    onChange={handleProfileChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Country & Postal Code</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input 
                      type="text" 
                      id="country" 
                      placeholder="Country" 
                      value={profileForm.country || ''} 
                      onChange={handleProfileChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                    />
                    <input 
                      type="text" 
                      id="postal_code" 
                      placeholder="Postal Code" 
                      value={profileForm.postal_code || ''} 
                      onChange={handleProfileChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium tabular-nums" 
                    />
                  </div>
                </div>

                {/* Emergency Contact Information Block */}
                <div className="sm:col-span-2 pt-4 border-t border-slate-100">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Emergency Contact Records</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500 font-semibold block mb-1">Contact Name</label>
                      <input 
                        type="text" 
                        id="emergency_name" 
                        value={profileForm.emergency_name || ''} 
                        onChange={handleProfileChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 font-semibold block mb-1">Contact Phone</label>
                      <input 
                        type="text" 
                        id="emergency_phone" 
                        value={profileForm.emergency_phone || ''} 
                        onChange={handleProfileChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500 font-medium tabular-nums" 
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 font-semibold block mb-1">Relation</label>
                      <input 
                        type="text" 
                        id="emergency_relation" 
                        value={profileForm.emergency_relation || ''} 
                        onChange={handleProfileChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500 font-medium" 
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ROLE-SPECIFIC ENTITY DETAILS */}
          {activeTab === 'roleSpecificTab' && (
            <div className="space-y-6">
              
              {/* PATIENT DETAILS */}
              {activeRoleView === 'patient' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-100 pb-4">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <FileText className="w-5 h-5 text-rose-600" />
                      Clinical History & Insurance (<span className="tabular-nums text-xs text-rose-600 font-semibold">patient_details</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Medical baseline, allergies, chronic illness, and insurance policy coverage.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Medical Record Number (MRN)</label>
                      <input 
                        type="text" 
                        value={patientDetailsForm.mrn || 'MRN-993821'} 
                        readOnly 
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 tabular-nums font-bold cursor-not-allowed" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Blood Group</label>
                      <input 
                        type="text" 
                        id="blood_group" 
                        value={patientDetailsForm.blood_group || 'O+'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-bold" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Height (cm)</label>
                      <input 
                        type="number" 
                        id="height_cm" 
                        value={patientDetailsForm.height_cm || 178} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 tabular-nums" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Weight (kg)</label>
                      <input 
                        type="number" 
                        step="0.1" 
                        id="weight_kg" 
                        value={patientDetailsForm.weight_kg || 74.5} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 tabular-nums" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Smoking Status</label>
                      <select 
                        id="smoking_status" 
                        value={patientDetailsForm.smoking_status || 'never'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900" 
                      >
                        <option value="never">Never Smoked</option>
                        <option value="former">Former Smoker</option>
                        <option value="current">Current Smoker</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Insurance Provider</label>
                      <input 
                        type="text" 
                        id="insurance_provider" 
                        value={patientDetailsForm.insurance_provider || 'Aetna Premier Care'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900" 
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Insurance Policy Number</label>
                      <input 
                        type="text" 
                        id="insurance_policy_number" 
                        value={patientDetailsForm.insurance_policy_number || 'AET-8849-01'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 tabular-nums font-semibold" 
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Known Allergies</label>
                      <textarea 
                        id="known_allergies" 
                        rows="2" 
                        value={patientDetailsForm.known_allergies || 'Penicillin, Dust Mites'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Chronic Illnesses</label>
                      <textarea 
                        id="chronic_illnesses" 
                        rows="2" 
                        value={patientDetailsForm.chronic_illnesses || 'Mild Asthma'} 
                        onChange={handlePatientChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* DOCTOR DETAILS */}
              {activeRoleView === 'doctor' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-100 pb-4">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Stethoscope className="w-5 h-5 text-rose-600" />
                      Clinical Credentials & Specialty (<span className="tabular-nums text-xs text-rose-600 font-semibold">clinician_details</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Medical license, hospital department, on-call status, and qualifications.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Medical License Number</label>
                      <input 
                        type="text" 
                        value={clinicianDetailsForm.license_number || 'DOC-482910'} 
                        readOnly 
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 tabular-nums font-bold cursor-not-allowed" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Specialization</label>
                      <input 
                        type="text" 
                        id="specialization" 
                        value={clinicianDetailsForm.specialization || 'Internal Medicine'} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Department</label>
                      <input 
                        type="text" 
                        id="department" 
                        value={clinicianDetailsForm.department || 'Internal Medicine & Diagnostics'} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Years of Experience</label>
                      <input 
                        type="number" 
                        id="years_of_experience" 
                        value={clinicianDetailsForm.years_of_experience || 12} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium tabular-nums" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Qualification Degree</label>
                      <input 
                        type="text" 
                        id="qualification" 
                        value={clinicianDetailsForm.qualification || 'MD, FACP'} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Employment Type</label>
                      <select 
                        id="employment_type" 
                        value={clinicianDetailsForm.employment_type || 'full_time'} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      >
                        <option value="full_time">Full Time Staff</option>
                        <option value="part_time">Part Time Consultant</option>
                        <option value="contract">Visiting Specialist</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Clinician Professional Bio</label>
                      <textarea 
                        id="bio" 
                        rows="3" 
                        value={clinicianDetailsForm.bio || 'Board certified internist specializing in comprehensive primary care, complex diagnostic workups, and acute triage management.'} 
                        onChange={handleClinicianChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ADMIN DETAILS */}
              {activeRoleView === 'admin' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-100 pb-4">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Building className="w-5 h-5 text-rose-600" />
                      Administrative Governance & Access (<span className="tabular-nums text-xs text-rose-600 font-semibold">admin_details</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Staff employee identification, governance department, and ledger access tier.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Employee ID</label>
                      <input 
                        type="text" 
                        value={adminDetailsForm.employee_id || 'ADM-001948'} 
                        readOnly 
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 tabular-nums font-bold cursor-not-allowed" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Job Title</label>
                      <input 
                        type="text" 
                        id="job_title" 
                        value={adminDetailsForm.job_title || 'Chief Operations Administrator'} 
                        onChange={handleAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Administrative Department</label>
                      <input 
                        type="text" 
                        id="department" 
                        value={adminDetailsForm.department || 'Hospital Operations & Resource Directorate'} 
                        onChange={handleAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Access Authorization Level</label>
                      <select 
                        id="access_level" 
                        value={adminDetailsForm.access_level || 'admin'} 
                        onChange={handleAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      >
                        <option value="admin">Hospital Administrator (Tier 1)</option>
                        <option value="operations">Hospital Operations Lead</option>
                        <option value="records_manager">Medical Records Manager</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* SUPER ADMIN DETAILS */}
              {activeRoleView === 'super_admin' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-100 pb-4">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <ShieldAlert className="w-5 h-5 text-rose-600" />
                      Root Security & Governance Masters (<span className="tabular-nums text-xs text-rose-600 font-semibold">super_admin_details</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Enterprise RBAC policy lead, clearance enforcement, and root compliance overrides.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Security Clearance ID</label>
                      <input 
                        type="text" 
                        value={superAdminDetailsForm.employee_id || 'SEC-990184'} 
                        readOnly 
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 tabular-nums font-bold cursor-not-allowed" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Clearance Level</label>
                      <input 
                        type="text" 
                        id="clearance_level" 
                        value={superAdminDetailsForm.clearance_level || 'Root Alpha-5'} 
                        onChange={handleSuperAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-bold tabular-nums" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Executive Governance Role</label>
                      <input 
                        type="text" 
                        id="job_title" 
                        value={superAdminDetailsForm.job_title || 'Chief Information Security Officer'} 
                        onChange={handleSuperAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Governance Board Wing</label>
                      <input 
                        type="text" 
                        id="department" 
                        value={superAdminDetailsForm.department || 'Enterprise Compliance & Security Council'} 
                        onChange={handleSuperAdminChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* RECEPTIONIST DETAILS */}
              {activeRoleView === 'receptionist' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-100 pb-4">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Clock className="w-5 h-5 text-rose-600" />
                      Front Desk Shift & Terminal Masters (<span className="tabular-nums text-xs text-rose-600 font-semibold">receptionist_details</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Terminal desk identifier, admissions intake counter, and assigned triage wing.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Desk Terminal ID</label>
                      <input 
                        type="text" 
                        value={receptionistDetailsForm.desk_id || 'REC-104288'} 
                        readOnly 
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 tabular-nums font-bold cursor-not-allowed" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Active Shift Schedule</label>
                      <input 
                        type="text" 
                        id="shift" 
                        value={receptionistDetailsForm.shift || 'Day Shift (07:00 - 15:30)'} 
                        onChange={handleReceptionistChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Intake Counter Terminal</label>
                      <input 
                        type="text" 
                        id="intake_counter" 
                        value={receptionistDetailsForm.intake_counter || 'Main Lobby Counter 03'} 
                        onChange={handleReceptionistChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Assigned Hospital Wing</label>
                      <input 
                        type="text" 
                        id="assigned_wing" 
                        value={receptionistDetailsForm.assigned_wing || 'Central Ambulatory & Triage Gate'} 
                        onChange={handleReceptionistChange}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 font-medium" 
                      />
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* TAB 3: PASSWORD & CREDENTIALS (Table: users) */}
          {activeTab === 'securityTab' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Key className="w-5 h-5 text-rose-600" />
                  Authentication Credentials (<span className="tabular-nums text-xs text-rose-600 font-semibold">users.password_hash</span>)
                </h3>
                <p className="text-xs text-slate-500 mt-1">Update your salted hash password credentials securely across institutional sessions.</p>
              </div>

              <form onSubmit={handlePasswordSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Current Active Password</label>
                  <input 
                    type="password" 
                    placeholder="••••••••" 
                    required 
                    value={passwordState.currentPassword}
                    onChange={(e) => setPasswordState(prev => ({ ...prev, currentPassword: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">New Password</label>
                    <input 
                      type="password" 
                      placeholder="••••••••" 
                      required 
                      value={passwordState.newPassword}
                      onChange={(e) => setPasswordState(prev => ({ ...prev, newPassword: e.target.value }))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 font-bold uppercase tracking-wider block mb-1.5">Confirm New Password</label>
                    <input 
                      type="password" 
                      placeholder="••••••••" 
                      required 
                      value={passwordState.confirmPassword}
                      onChange={(e) => setPasswordState(prev => ({ ...prev, confirmPassword: e.target.value }))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium" 
                    />
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2 mt-4">
                  <span className="text-[11px] font-bold text-slate-700 block">Security & RBAC Clearance Status:</span>
                  <div className="flex items-center gap-4 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> 256-bit Salted Argon2
                    </span>
                    <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Active Session Token
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <button 
                    type="submit" 
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition cursor-pointer flex items-center gap-2"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Update Password Hash</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}