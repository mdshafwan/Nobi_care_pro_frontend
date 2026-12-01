import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ClinicalProvider } from "./context/ClinicalContext";
import { FinanceProvider } from "./context/FinanceContext";
import AppLayout from "./components/layout/AppLayout";
import ToastContainer from "./components/common/ToastContainer";


// Authentication
import LoginPage from "./pages/auth/LoginPage";


// Super Admin Workspace Page (Located in pages/admin/)
import SuperAdminGovernancePage from "./pages/admin/SuperAdminGovernancePage";


// Receptionist Workspace Pages
import ReceptionistDeskPage from "./pages/receptionist/ReceptionistDeskPage";
import ReceptionistRequestsPage from "./pages/receptionist/ReceptionistRequestsPage";
import ReceptionistBillingPage from "./pages/receptionist/ReceptionistBillingPage";


// Patient Workspace Pages
import PatientOverviewPage from "./pages/patient/PatientOverviewPage";
import PatientTokenPage from "./pages/patient/PatientTokenPage";
import SymptomCheckerPage from "./pages/patient/SymptomCheckerPage";
import LabOcrPage from "./pages/patient/LabOcrPage";


// Doctor / Clinical Workspace Pages
import DoctorTriagePage from "./pages/doctor/DoctorTriagePage";
import DoctorConsultationPage from "./pages/doctor/DoctorConsultationPage";
import DoctorApprovalsPage from "./pages/doctor/DoctorApprovalsPage";


// Admin Workspace Pages
import AdminAnalyticsPage from "./pages/admin/AdminAnalyticsPage";
import AdminLedgerPage from "./pages/admin/AdminLedgerPage";
import AdminMastersPage from "./pages/admin/AdminMastersPage";


// Shared Pages (Check if your folder is named 'common' or 'shared')
// If your folder is named 'common', these imports resolve cleanly:
import AiAssistantPage from "./pages/common/AiAssistantPage";
import ProfileSettingsPage from "./pages/common/ProfileSettingsPage";
import CareMessagesPage from "./pages/common/CareMessagesPage";


function ProtectedRoute({ children }) {
  const { currentUser, user } = useAuth();
  const activeUser = currentUser || user;
  if (!activeUser) {
    return <Navigate to="/login" replace />;
  }
  return children;
}


function RoleRoute({ allowedRoles, children }) {
  const auth = useAuth();
  const activeUser = auth?.currentUser || auth?.user;
  if (!activeUser) return <Navigate to="/login" replace />;


  const role = (
    auth?.activeRoleView ||
    activeUser?.role ||
    localStorage.getItem("nobicare_role") ||
    localStorage.getItem("hospital_active_role") ||
    "patient"
  ).toLowerCase();


  if (allowedRoles && !allowedRoles.includes(role)) {
    return <RoleHomeRedirect />;
  }


  return children;
}


function RoleHomeRedirect() {
  const auth = useAuth();
  const activeUser = auth?.currentUser || auth?.user;
  if (!activeUser) return <Navigate to="/login" replace />;


  const role = (
    auth?.activeRoleView ||
    activeUser?.role ||
    localStorage.getItem("nobicare_role") ||
    localStorage.getItem("hospital_active_role") ||
    "patient"
  ).toLowerCase();


  if (role === "super_admin") return <Navigate to="/super-admin-governance" replace />;
  if (role === "admin") return <Navigate to="/admin-analytics" replace />;
  if (role === "doctor") return <Navigate to="/doctor-triage" replace />;
  if (role === "receptionist") return <Navigate to="/receptionist-desk" replace />;
  return <Navigate to="/patient-overview" replace />;
}


export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ClinicalProvider>
            <FinanceProvider>
              <ToastContainer />
              <Routes>
                {/* Public Authentication */}
                <Route path="/login" element={<LoginPage />} />


                {/* Authenticated Dashboard */}
                <Route
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<RoleHomeRedirect />} />


                  {/* Super Admin Workspace */}
                  <Route
                    path="/super-admin-governance"
                    element={
                      <RoleRoute allowedRoles={["super_admin"]}>
                        <SuperAdminGovernancePage />
                      </RoleRoute>
                    }
                  />


                  {/* Receptionist Workspace */}
                  <Route
                    path="/receptionist-desk"
                    element={
                      <RoleRoute allowedRoles={["receptionist", "admin", "super_admin"]}>
                        <ReceptionistDeskPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/receptionist-requests"
                    element={
                      <RoleRoute allowedRoles={["receptionist", "admin", "super_admin"]}>
                        <ReceptionistRequestsPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/receptionist-billing"
                    element={
                      <RoleRoute allowedRoles={["receptionist", "admin", "super_admin"]}>
                        <ReceptionistBillingPage />
                      </RoleRoute>
                    }
                  />


                  {/* Patient Workspace */}
                  <Route
                    path="/patient-overview"
                    element={
                      <RoleRoute allowedRoles={["patient", "admin", "super_admin"]}>
                        <PatientOverviewPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/patient-token"
                    element={
                      <RoleRoute allowedRoles={["patient", "receptionist", "doctor", "admin", "super_admin"]}>
                        <PatientTokenPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/symptom-checker"
                    element={
                      <RoleRoute allowedRoles={["patient", "admin", "super_admin"]}>
                        <SymptomCheckerPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/lab-ocr"
                    element={
                      <RoleRoute allowedRoles={["patient", "admin", "super_admin"]}>
                        <LabOcrPage />
                      </RoleRoute>
                    }
                  />


                  {/* Doctor Workspace */}
                  <Route
                    path="/doctor-triage"
                    element={
                      <RoleRoute allowedRoles={["doctor", "admin", "super_admin"]}>
                        <DoctorTriagePage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/doctor-consultation"
                    element={
                      <RoleRoute allowedRoles={["doctor", "admin", "super_admin"]}>
                        <DoctorConsultationPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/doctor-approvals"
                    element={
                      <RoleRoute allowedRoles={["doctor", "admin", "super_admin"]}>
                        <DoctorApprovalsPage />
                      </RoleRoute>
                    }
                  />


                  {/* Admin Workspace */}
                  <Route
                    path="/admin-analytics"
                    element={
                      <RoleRoute allowedRoles={["admin", "super_admin"]}>
                        <AdminAnalyticsPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/admin-ledger"
                    element={
                      <RoleRoute allowedRoles={["admin", "super_admin"]}>
                        <AdminLedgerPage />
                      </RoleRoute>
                    }
                  />
                  <Route
                    path="/admin-masters"
                    element={
                      <RoleRoute allowedRoles={["admin", "super_admin"]}>
                        <AdminMastersPage />
                      </RoleRoute>
                    }
                  />


                  {/* Shared Assistant, Messages & Settings */}
                  <Route path="/care-messages" element={<CareMessagesPage />} />
                  <Route path="/ai-assistant" element={<AiAssistantPage />} />
                  <Route path="/profile-settings" element={<ProfileSettingsPage />} />
                </Route>


                {/* Catch-all */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </FinanceProvider>
          </ClinicalProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}