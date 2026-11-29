import React, { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { 
  X, 
  User, 
  ShieldCheck, 
  Mail, 
  Phone, 
  MapPin, 
  Stethoscope, 
  CreditCard, 
  HeartHandshake, 
  Building2, 
  Clock, 
  Save, 
  AlertCircle 
} from "lucide-react";

export default function EditProfileModal({ isOpen, onClose }) {
  const { currentUser, updateProfile } = useAuth();
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    address: "",
    department: "",
    specialty: "",
    licenseNumber: "",
    badgeNumber: "",
    shift: "",
    desk: "",
    emergencyContact: "",
    bloodGroup: "",
    allergies: "",
    notes: ""
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync state whenever the modal opens or currentUser updates
  useEffect(() => {
    if (currentUser && isOpen) {
      setFormData({
        fullName: currentUser.fullName || currentUser.name || "",
        email: currentUser.email || "",
        phone: currentUser.phone || "",
        address: currentUser.address || "",
        department: currentUser.department || "",
        specialty: currentUser.specialty || "",
        licenseNumber: currentUser.licenseNumber || currentUser.license || currentUser.badge || "",
        badgeNumber: currentUser.badgeNumber || currentUser.badge || currentUser.mrn || "",
        shift: currentUser.shift || "",
        desk: currentUser.desk || currentUser.counter || "",
        emergencyContact: currentUser.emergencyContact || "",
        bloodGroup: currentUser.bloodGroup || "",
        allergies: currentUser.allergies || "",
        notes: currentUser.notes || currentUser.bio || ""
      });
    }
  }, [currentUser, isOpen]);

  if (!isOpen || !currentUser) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const updatedPayload = {
        ...currentUser,
        ...formData,
        name: formData.fullName,
        fullName: formData.fullName
      };

      if (updateProfile) {
        updateProfile(updatedPayload);
      }

      showToast({
        title: "Profile Updated",
        message: "Your account credentials and directory records have been synchronized.",
        type: "success"
      });
      onClose();
    } catch (err) {
      showToast({
        title: "Update Failed",
        message: "Could not persist profile changes. Please try again.",
        type: "error"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getRoleBadge = (role) => {
    switch (role) {
      case "super_admin":
        return { label: "Super Admin Clearance", bg: "bg-purple-100 text-purple-800 border-purple-200" };
      case "admin":
        return { label: "Hospital Administration", bg: "bg-blue-100 text-blue-800 border-blue-200" };
      case "doctor":
        return { label: "Attending Physician / SaMD", bg: "bg-emerald-100 text-emerald-800 border-emerald-200" };
      case "receptionist":
        return { label: "Front Desk & Intake", bg: "bg-amber-100 text-amber-800 border-amber-200" };
      case "patient":
      default:
        return { label: "Registered Patient EHR", bg: "bg-red-100 text-red-800 border-red-200" };
    }
  };

  const roleBadge = getRoleBadge(currentUser.role);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-fadeIn">
      <div 
        className="bg-white rounded-[28px] w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-100 text-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-slate-50 via-white to-slate-50 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center border border-red-100 shadow-sm">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${roleBadge.bg}`}>
                  {roleBadge.label}
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  ID: {currentUser.mrn || currentUser.badge || currentUser.licenseNumber || "N/A"}
                </span>
              </div>
              <h3 className="text-base font-extrabold text-slate-900 leading-snug mt-0.5">
                Edit Professional Profile & EHR Identity
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Modal"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Section 1: Core Identity */}
          <div className="space-y-3">
            <h4 className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500" /> Core Account Credentials
            </h4>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Legal Name *</label>
                <div className="relative">
                  <input
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition"
                    placeholder="e.g. Dr. Sarah Jenkins, MD"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                <div className="relative">
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition"
                    placeholder="e.g. s.jenkins@hospital.org"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone</label>
                <div className="relative">
                  <input
                    type="text"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition"
                    placeholder="+1 (555) 019-2834"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Physical / Street Address</label>
                <div className="relative">
                  <input
                    type="text"
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 transition"
                    placeholder="e.g. 742 Evergreen Terrace, Sector 4"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Role-Specific Professional Attributes */}
          {(currentUser.role === "doctor" || currentUser.role === "admin" || currentUser.role === "super_admin") && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <h4 className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                <Stethoscope className="w-3.5 h-3.5 text-slate-500" /> Clinical & Administrative Authorizations
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {currentUser.role === "doctor" ? "Medical Specialty" : "Department / Unit"}
                  </label>
                  <input
                    type="text"
                    name={currentUser.role === "doctor" ? "specialty" : "department"}
                    value={currentUser.role === "doctor" ? formData.specialty : formData.department}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                    placeholder={currentUser.role === "doctor" ? "e.g. Interventional Cardiology" : "e.g. Hospital Operations"}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {currentUser.role === "doctor" ? "Medical License / NPI" : "Security Badge / Clearance"}
                  </label>
                  <input
                    type="text"
                    name="licenseNumber"
                    value={formData.licenseNumber}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                    placeholder={currentUser.role === "doctor" ? "e.g. DOC-482910" : "e.g. SEC-990184"}
                  />
                </div>
              </div>
            </div>
          )}

          {currentUser.role === "receptionist" && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <h4 className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-500" /> Front Desk & Station Roster
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Assigned Counter / Desk</label>
                  <input
                    type="text"
                    name="desk"
                    value={formData.desk}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                    placeholder="e.g. Intake Counter 1 (Main Lobby)"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Duty Shift Schedule</label>
                  <input
                    type="text"
                    name="shift"
                    value={formData.shift}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                    placeholder="e.g. Morning (07:00 AM – 03:30 PM)"
                  />
                </div>
              </div>
            </div>
          )}

          {currentUser.role === "patient" && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <h4 className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                <HeartHandshake className="w-3.5 h-3.5 text-slate-500" /> Emergency & EHR Medical Notes
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Emergency Contact & Phone</label>
                  <input
                    type="text"
                    name="emergencyContact"
                    value={formData.emergencyContact}
                    onChange={handleChange}
                    placeholder="e.g. Sarah Vance (+1 555-0199)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Blood Group</label>
                  <select
                    name="bloodGroup"
                    value={formData.bloodGroup}
                    onChange={handleChange}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                  >
                    <option value="">Select Blood Group</option>
                    <option value="O+">O Positive (O+)</option>
                    <option value="O-">O Negative (O-)</option>
                    <option value="A+">A Positive (A+)</option>
                    <option value="A-">A Negative (A-)</option>
                    <option value="B+">B Positive (B+)</option>
                    <option value="B-">B Negative (B-)</option>
                    <option value="AB+">AB Positive (AB+)</option>
                    <option value="AB-">AB Negative (AB-)</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Known Drug Allergies & Warnings</label>
                  <input
                    type="text"
                    name="allergies"
                    value={formData.allergies}
                    onChange={handleChange}
                    placeholder="e.g. Penicillin, Sulfa drugs, Latex (or NKDA)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Clinical/Administrative Bio Notes */}
          <div className="space-y-1.5 pt-2">
            <label className="block text-xs font-bold text-slate-700">Bio / Administrative Remarks</label>
            <textarea
              name="notes"
              rows={2}
              value={formData.notes}
              onChange={handleChange}
              placeholder="Enter optional bio, medical directives, or department notes..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-red-600 transition resize-none"
            />
          </div>

          <div className="flex items-center gap-2 p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-[11px] font-medium text-amber-800">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>Updates will immediately reflect across your clinical orders, prescriptions, and audit records.</span>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition shadow-md shadow-red-600/20 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {isSubmitting ? "Saving Records..." : "Save Profile Records"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}