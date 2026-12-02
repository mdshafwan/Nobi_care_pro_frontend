import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import {
  readStoredSession,
  writeStoredSession,
  clearStoredSession,
  SESSION_KEYS,
  VALID_ROLES,
} from "../services/api";



const AuthContext = createContext(null);



// Old demo-data keys from the mock version. Removed once on load.
const LEGACY_DEMO_KEYS = ["hospital_profiles_db", "nobi_profiles_db"];



const ROLE_LABELS = {
  patient: "Patient",
  receptionist: "Front Desk",
  doctor: "Attending MD",
  admin: "System Admin",
};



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
  // One session object (token, role, user), read from storage once on load.
  const [session, setSession] = useState(readStoredSession);


  // The role the UI shows. Starts as the real login role.
  // switchWorkspace can change it in memory only. Nothing is written to storage.
  const [viewRole, setViewRole] = useState(session.role);


  const token = session.token;
  const activeUser = session.user;
  const activeRoleView = viewRole;



  const applySession = useCallback((next) => {
    setSession(next);
    setViewRole(next.role);
  }, []);



  // One-time cleanup of the old mock data
  useEffect(() => {
    LEGACY_DEMO_KEYS.forEach((key) => localStorage.removeItem(key));
  }, []);



  // Another tab logged in, logged out, or switched account: follow the stored session.
  // This keeps the role on screen in line with the token that requests send.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === null || SESSION_KEYS.includes(e.key)) {
        applySession(readStoredSession());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [applySession]);



  // Role-specific details, built only from the live user.
  // Only fields that exist in the database are listed here.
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
            address: u.address || "",
            attendant_name: u.attendantName || "",
            attendant_relation: u.attendantRelation || "",
            attendant_phone: u.attendantPhone || "",
          },
        };
      case "doctor":
        return {
          ...base,
          clinician_details: {
            staff_id: staffId,
            specialty: u.department || "",
            chamber: u.chamber || "",
          },
        };
      case "admin":
        return {
          ...base,
          admin_details: { employee_id: staffId, department: u.department || "" },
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
  const login = useCallback(
    (role, authToken, userPayload) => {
      const cleanRole = (role || "").trim().toLowerCase();



      if (!VALID_ROLES.includes(cleanRole) || !authToken) {
        return { success: false, error: "Invalid login response." };
      }



      const payload = userPayload || {};



      writeStoredSession({ token: authToken, role: cleanRole, user: payload });
      applySession({ token: authToken, role: cleanRole, user: payload });



      return { success: true, user: payload };
    },
    [applySession]
  );



  const logout = useCallback(() => {
    clearStoredSession();
    applySession({ token: null, role: null, user: null });
  }, [applySession]);



  // In-memory view switch only. Storage is not changed, and the backend still checks the real token.
  const switchWorkspace = useCallback(
    (role) => {
      const cleanRole = (role || "").trim().toLowerCase();
      if (VALID_ROLES.includes(cleanRole) && token) {
        setViewRole(cleanRole);
      }
    },
    [token]
  );



  // Save point after a profile change.
  // Pass the `user` object from the server (PATCH /api/auth/me/profile or GET /api/auth/me).
  // Pass the user object itself, not the whole response. Nothing is merged locally.
  const updateCurrentRoleProfile = useCallback((freshUser) => {
    if (!freshUser || typeof freshUser !== "object") return;
    setSession((prev) => {
      if (!prev.token || !prev.role) return prev;
      writeStoredSession({ token: prev.token, role: prev.role, user: freshUser });
      return { ...prev, user: freshUser };
    });
  }, []);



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