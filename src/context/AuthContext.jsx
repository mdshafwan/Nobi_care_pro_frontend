import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";


const AuthContext = createContext(null);


const VALID_ROLES = ["patient", "receptionist", "doctor", "admin", "super_admin"];


// Old demo-data keys from the mock version. Removed once on load.
const LEGACY_DEMO_KEYS = ["hospital_profiles_db", "nobi_profiles_db"];


const ROLE_LABELS = {
  patient: "Patient",
  receptionist: "Front Desk",
  doctor: "Attending MD",
  admin: "System Admin",
  super_admin: "Super Admin",
};


function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}


function getName(u) {
  return u?.fullName || u?.full_name || u?.name || "";
}


function getStaffId(u) {
  return (
    u?.staffOrMrnId ||
    u?.staff_or_mrn_id ||
    u?.badgeId ||
    u?.badge_id ||
    u?.mrn ||
    u?.MRN ||
    null
  );
}


export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    return localStorage.getItem("nobicare_token") || localStorage.getItem("hospital_access_token") || null;
  });


  const [activeRoleView, setActiveRoleView] = useState(() => {
    const hasToken = localStorage.getItem("nobicare_token") || localStorage.getItem("hospital_access_token");
    const stored = localStorage.getItem("medmind_role");
    return hasToken && VALID_ROLES.includes(stored) ? stored : null;
  });


  const [activeUser, setActiveUser] = useState(() => readJSON("hospital_active_user", null));


  // One-time cleanup of the old mock data
  useEffect(() => {
    LEGACY_DEMO_KEYS.forEach((key) => localStorage.removeItem(key));
  }, []);


  // Keep session keys in sync
  useEffect(() => {
    if (activeRoleView) {
      localStorage.setItem("medmind_role", activeRoleView);
    } else {
      localStorage.removeItem("medmind_role");
    }
  }, [activeRoleView]);


  useEffect(() => {
    if (activeUser) {
      localStorage.setItem("hospital_active_user", JSON.stringify(activeUser));
    } else {
      localStorage.removeItem("hospital_active_user");
    }
  }, [activeUser]);


  // Role-specific details, built only from the live user
  const currentRoleData = useMemo(() => {
    if (!activeRoleView) return null;


    const u = activeUser || {};
    const name = getName(u);
    const staffId = getStaffId(u);
    const mrn = u.mrn || u.MRN || null;


    const profile = {
      full_name: name,
      email: u.email || "",
      phone: u.phone || "",
      dob: u.dob || "",
      gender: u.gender || "",
      avatar: u.avatar || null,
    };


    const base = { role: activeRoleView, profile };


    switch (activeRoleView) {
      case "patient":
        return {
          ...base,
          patient_details: {
            mrn,
            blood_group: u.bloodGroup || u.blood_group || "",
            allergies: u.allergies || "",
            emergency_contact: u.emergencyContact || u.emergency_contact || "",
          },
        };
      case "doctor":
        return {
          ...base,
          clinician_details: {
            license_number: staffId,
            department: u.department || "",
            chamber: u.chamber || "",
            consultation_fee: u.opdFee ?? u.opd_fee ?? null,
          },
        };
      case "admin":
        return {
          ...base,
          admin_details: { employee_id: staffId, department: u.department || "" },
        };
      case "super_admin":
        return {
          ...base,
          super_admin_details: { employee_id: staffId },
        };
      case "receptionist":
        return {
          ...base,
          receptionist_details: { desk_id: staffId },
        };
      default:
        return base;
    }
  }, [activeRoleView, activeUser]);


  // Live user object used by the header, sidebar, and pages
  const currentUser = useMemo(() => {
    if (!activeRoleView) return null;


    const u = activeUser || {};
    const name = getName(u) || "User";
    const staffId = getStaffId(u);
    const mrn = u.mrn || u.MRN || null;
    const roleLabel = ROLE_LABELS[activeRoleView] || "Staff";


    return {
      ...u,
      name,
      full_name: name,
      role: activeRoleView,
      email: u.email || "",
      phone: u.phone || "",
      mrn,
      badgeId: staffId,
      avatar: u.avatar || null,
      badge: `${roleLabel} • ${activeRoleView === "patient" ? mrn || "—" : staffId || "—"}`,
      id: activeRoleView === "patient" ? mrn : staffId,
    };
  }, [activeUser, activeRoleView]);


  // Compatibility shim: pages that read profilesDB[role] get the live role data
  const profilesDB = useMemo(() => {
    if (!activeRoleView || !currentRoleData) return {};
    return { [activeRoleView]: currentRoleData };
  }, [activeRoleView, currentRoleData]);


  // Store the real backend login result
  const login = useCallback((role, authToken, userPayload) => {
    const cleanRole = (role || "").trim().toLowerCase();


    if (!VALID_ROLES.includes(cleanRole) || !authToken) {
      return { success: false, error: "Invalid login response." };
    }


    const payload = userPayload || {};


    setToken(authToken);
    setActiveRoleView(cleanRole);
    setActiveUser(payload);


    localStorage.setItem("nobicare_token", authToken);
    localStorage.setItem("hospital_access_token", authToken);
    localStorage.setItem("nobicare_role", cleanRole);


    const mrn = payload.mrn || payload.MRN;
    if (cleanRole === "patient" && mrn) {
      localStorage.setItem("hospital_active_patient_mrn", mrn);
    } else {
      localStorage.removeItem("hospital_active_patient_mrn");
    }


    return { success: true, user: payload };
  }, []);


  const logout = useCallback(() => {
    localStorage.removeItem("nobicare_token");
    localStorage.removeItem("hospital_access_token");
    localStorage.removeItem("nobicare_role");
    localStorage.removeItem("medmind_role");
    localStorage.removeItem("hospital_active_user");
    localStorage.removeItem("hospital_active_patient_mrn");
    setToken(null);
    setActiveRoleView(null);
    setActiveUser(null);
  }, []);


  // UI-only view switch, limited to valid roles. Real permissions are enforced by the backend.
  const switchWorkspace = useCallback((role) => {
    const cleanRole = (role || "").trim().toLowerCase();
    if (VALID_ROLES.includes(cleanRole) && token) {
      setActiveRoleView(cleanRole);
    }
  }, [token]);


  // Merge profile edits into the live user (in memory and localStorage)
  const updateCurrentRoleProfile = useCallback((updatedProfile, updatedDetails) => {
    if (!activeRoleView) return;
    setActiveUser((prev) => ({
      ...(prev || {}),
      ...(updatedProfile || {}),
      ...(updatedDetails || {}),
    }));
  }, [activeRoleView]);


  return (
    <AuthContext.Provider
      value={{
        token,
        isAuthenticated: !!token,
        user: currentUser,
        currentUser,
        currentRoleData,
        profilesDB,
        activeRoleView,
        login,
        logout,
        switchWorkspace,
        updateCurrentRoleProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}


export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}