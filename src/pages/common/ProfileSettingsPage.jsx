import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/api';
import { User, Key, Layers, Check, Lock } from 'lucide-react';



const PLACEHOLDER_EMAIL_SUFFIX = '@patient.nobipro.internal';
const PASSWORD_MIN_LENGTH = 8;



const ROLE_TITLES = {
  patient: 'Patient',
  doctor: 'Attending doctor',
  admin: 'Hospital administrator',
  receptionist: 'Front desk',
};



const ROLE_TAB_TITLES = {
  patient: 'Medical record',
  doctor: 'Clinical details',
  admin: 'Administrative details',
  receptionist: 'Desk details',
};



const inputClass =
  'w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition font-medium';



const readOnlyClass =
  'w-full bg-slate-100 border border-slate-200 rounded-xl p-3 text-slate-700 font-bold cursor-not-allowed';



const labelClass = 'text-slate-700 font-bold uppercase tracking-wider block mb-1.5 text-xs';



// The placeholder address is internal. Show an empty box instead.
function visibleEmail(value) {
  if (!value || value.endsWith(PLACEHOLDER_EMAIL_SUFFIX)) return '';
  return value;
}



// Shows the server's reason. Falls back to a plain message when the server sends a list.
function errorMessage(error, fallback) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}



function initialsOf(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}



// Form values come only from the live user data (which the server supplied).
function buildProfileForm(data) {
  const profile = data?.profile || {};
  const patient = data?.patient_details || {};
  const clinician = data?.clinician_details || {};
  const admin = data?.admin_details || {};

  return {
    fullName: profile.full_name || '',
    email: visibleEmail(profile.email),
    phone: profile.phone || '',
    dob: profile.dob || '',
    gender: profile.gender || '',
    address: patient.address || '',
    attendantName: patient.attendant_name || '',
    attendantRelation: patient.attendant_relation || '',
    attendantPhone: patient.attendant_phone || '',
    department: clinician.specialty || admin.department || '',
  };
}



function Field({ label, hint, className = '', children }) {
  return (
    <div className={className}>
      <label className={labelClass}>{label}</label>
      {children}
      {hint && <p className="text-[11px] text-slate-500 mt-1">{hint}</p>}
    </div>
  );
}



export default function ProfileSettingsPage() {
  const { currentRoleData, activeRoleView, updateCurrentRoleProfile } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('personal');
  const [form, setForm] = useState(() => buildProfileForm(currentRoleData));
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const isPatient = activeRoleView === 'patient';
  const isStaffWithDepartment = activeRoleView === 'doctor' || activeRoleView === 'admin';

  const patientDetails = currentRoleData?.patient_details || {};
  const clinicianDetails = currentRoleData?.clinician_details || {};
  const adminDetails = currentRoleData?.admin_details || {};
  const receptionistDetails = currentRoleData?.receptionist_details || {};

  const displayName = currentRoleData?.profile?.full_name || 'Your profile';

  const identifier =
    (isPatient && patientDetails.mrn) ||
    (activeRoleView === 'doctor' && clinicianDetails.staff_id) ||
    (activeRoleView === 'admin' && adminDetails.employee_id) ||
    (activeRoleView === 'receptionist' && receptionistDetails.desk_id) ||
    '';

  const tabs = [
    { id: 'personal', label: 'Personal & contact', icon: User },
    { id: 'role', label: ROLE_TAB_TITLES[activeRoleView] || 'Role details', icon: Layers },
    { id: 'security', label: 'Password', icon: Key },
  ];



  // Load the fresh profile from the server when the page opens
  useEffect(() => {
    let cancelled = false;
    authService
      .getCurrentUser()
      .then((freshUser) => {
        if (!cancelled && freshUser) updateCurrentRoleProfile(freshUser);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            errorMessage(error, 'Your profile could not be loaded. Showing the last saved details.')
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [updateCurrentRoleProfile]);



  // Reset the form whenever the saved profile changes (after load or save)
  useEffect(() => {
    setForm(buildProfileForm(currentRoleData));
  }, [currentRoleData]);



  const setField = (key) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };



  // Every editable field is sent on each save, even when blank.
  // A blank value clears the field on the server.
  const buildSavePayload = () => {
    const payload = {
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
    };

    if (isPatient) {
      payload.dob = form.dob;
      payload.gender = form.gender;
      payload.address = form.address;
      payload.attendantName = form.attendantName;
      payload.attendantRelation = form.attendantRelation;
      payload.attendantPhone = form.attendantPhone;
    }

    if (isStaffWithDepartment) {
      payload.department = form.department;
    }

    return payload;
  };



  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const response = await authService.updateMyProfile(buildSavePayload());
      if (response?.user) updateCurrentRoleProfile(response.user);
      showToast(response?.message || 'Your profile is saved.', 'success');
    } catch (error) {
      showToast(
        errorMessage(error, 'Your profile could not be saved. Nothing was changed. Please try again.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };



  const handleChangePassword = async (e) => {
    e.preventDefault();

    if (!passwordForm.currentPassword) {
      showToast('Enter your current password. Nothing was changed.', 'error');
      return;
    }
    if (passwordForm.newPassword.length < PASSWORD_MIN_LENGTH) {
      showToast('The new password must be at least 8 characters. Nothing was changed.', 'error');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showToast('The new passwords do not match. Nothing was changed.', 'error');
      return;
    }

    setIsChangingPassword(true);
    try {
      const response = await authService.changeMyPassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast(response?.message || 'Your password is changed.', 'success');
    } catch (error) {
      // Passwords stay in the form so the user can correct and retry.
      showToast(
        errorMessage(error, 'Your password could not be changed. Nothing was changed. Please try again.'),
        'error'
      );
    } finally {
      setIsChangingPassword(false);
    }
  };



  const setPasswordField = (key) => (e) => {
    const value = e.target.value;
    setPasswordForm((prev) => ({ ...prev, [key]: value }));
  };



  return (
    <div className="space-y-8 animate-in fade-in duration-200 font-sans">

      {/* TOP PROFILE CARD */}
      <div className="bg-white rounded-3xl p-6 lg:p-8 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
        <div className="w-20 h-20 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-2xl font-black flex items-center justify-center shrink-0">
          {initialsOf(displayName)}
        </div>
        <div>
          <h2 className="text-2xl font-black text-slate-900">{displayName}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {ROLE_TITLES[activeRoleView] || 'Account'}
            {identifier ? ` • ${identifier}` : ''}
          </p>
          {loadError && <p className="text-xs text-amber-700 mt-2">{loadError}</p>}
        </div>
      </div>

      {/* TABS AND CONTENT */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">

        {/* LEFT TAB MENU */}
        <div className="md:col-span-4 bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs space-y-2 h-fit">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full text-left px-4 py-3.5 rounded-2xl text-xs flex items-center gap-3 transition cursor-pointer border ${
                  isActive
                    ? 'bg-rose-50 text-rose-700 font-bold border-rose-200'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-semibold border-transparent'
                }`}
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* RIGHT CONTENT */}
        <div className="md:col-span-8 bg-white rounded-3xl p-6 lg:p-8 border border-slate-200/80 shadow-xs">

          {/* TAB 1: PERSONAL & CONTACT */}
          {activeTab === 'personal' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <User className="w-5 h-5 text-rose-600" />
                  Personal & contact
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {isPatient
                    ? 'Your name, login email, phone, date of birth, address and emergency contact.'
                    : 'Your name, login email and phone.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                <Field label="Full name">
                  <input type="text" value={form.fullName} onChange={setField('fullName')} className={inputClass} />
                </Field>

                <Field
                  label="Email"
                  hint={
                    isPatient
                      ? 'Optional. Leave blank if you have none.'
                      : 'Required. This is your login email.'
                  }
                >
                  <input type="email" value={form.email} onChange={setField('email')} className={inputClass} />
                </Field>

                <Field label="Phone number" hint={isPatient ? 'Required.' : undefined}>
                  <input type="text" value={form.phone} onChange={setField('phone')} className={inputClass} />
                </Field>

                {isPatient && (
                  <>
                    <Field label="Date of birth">
                      <input type="date" value={form.dob} onChange={setField('dob')} className={inputClass} />
                    </Field>

                    <Field label="Gender">
                      <select value={form.gender} onChange={setField('gender')} className={inputClass}>
                        <option value="">Not set</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </Field>

                    <Field label="Street address" className="sm:col-span-2">
                      <input type="text" value={form.address} onChange={setField('address')} className={inputClass} />
                    </Field>

                    <div className="sm:col-span-2 pt-4 border-t border-slate-100">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                        Emergency contact
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Field label="Contact name">
                          <input
                            type="text"
                            value={form.attendantName}
                            onChange={setField('attendantName')}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Relation">
                          <input
                            type="text"
                            value={form.attendantRelation}
                            onChange={setField('attendantRelation')}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Contact phone">
                          <input
                            type="text"
                            value={form.attendantPhone}
                            onChange={setField('attendantPhone')}
                            className={inputClass}
                          />
                        </Field>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="px-6 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : 'Save changes'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: ROLE DETAILS */}
          {activeTab === 'role' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-rose-600" />
                  {ROLE_TAB_TITLES[activeRoleView] || 'Role details'}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                {activeRoleView === 'patient' && (
                  <>
                    <Field label="Medical record number">
                      <input type="text" readOnly value={patientDetails.mrn || ''} className={readOnlyClass} />
                    </Field>
                    <Field label="Blood group">
                      <input
                        type="text"
                        readOnly
                        value={patientDetails.blood_group || ''}
                        placeholder="Not recorded"
                        className={readOnlyClass}
                      />
                    </Field>
                    <Field label="Known allergies" className="sm:col-span-2">
                      <textarea
                        readOnly
                        rows="2"
                        value={patientDetails.allergies || ''}
                        placeholder="Not recorded"
                        className={readOnlyClass}
                      />
                    </Field>
                    <p className="sm:col-span-2 text-[11px] text-slate-500">
                      Only the hospital team can change your blood group and allergies.
                    </p>
                  </>
                )}

                {activeRoleView === 'doctor' && (
                  <>
                    <Field label="Staff ID">
                      <input type="text" readOnly value={clinicianDetails.staff_id || ''} className={readOnlyClass} />
                    </Field>
                    <Field label="Specialty">
                      <input type="text" value={form.department} onChange={setField('department')} className={inputClass} />
                    </Field>
                    <Field label="Chamber" hint="Set by the administrator." className="sm:col-span-2">
                      <input
                        type="text"
                        readOnly
                        value={clinicianDetails.chamber || ''}
                        placeholder="Not set"
                        className={readOnlyClass}
                      />
                    </Field>
                  </>
                )}

                {activeRoleView === 'admin' && (
                  <>
                    <Field label="Employee ID">
                      <input type="text" readOnly value={adminDetails.employee_id || ''} className={readOnlyClass} />
                    </Field>
                    <Field label="Department">
                      <input type="text" value={form.department} onChange={setField('department')} className={inputClass} />
                    </Field>
                  </>
                )}

                {activeRoleView === 'receptionist' && (
                  <Field label="Desk ID">
                    <input type="text" readOnly value={receptionistDetails.desk_id || ''} className={readOnlyClass} />
                  </Field>
                )}
              </div>

              {isStaffWithDepartment && (
                <div className="pt-4 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                    className="px-6 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSaving ? 'Saving...' : 'Save changes'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PASSWORD */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Key className="w-5 h-5 text-rose-600" />
                  Change password
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  At least 8 characters. The new password must be different from the current one.
                </p>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
                <Field label="Current password">
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={passwordForm.currentPassword}
                    onChange={setPasswordField('currentPassword')}
                    className={inputClass}
                  />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="New password">
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      value={passwordForm.newPassword}
                      onChange={setPasswordField('newPassword')}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Confirm new password">
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      value={passwordForm.confirmPassword}
                      onChange={setPasswordField('confirmPassword')}
                      className={inputClass}
                    />
                  </Field>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isChangingPassword}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isChangingPassword ? 'Updating...' : 'Update password'}</span>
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