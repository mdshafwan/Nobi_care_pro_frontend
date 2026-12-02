import axios from 'axios';




// lazy loading
// env live url
// cors add --> (frontend to backend connectivity checking dude) verification




const API_BASE_URL = 'http://localhost:8000';




// ---------- Session storage (single source of truth) ----------




export const VALID_ROLES = ['patient', 'receptionist', 'doctor', 'admin'];




// Every key that holds the login session. Written together, read together, cleared together.
export const SESSION_KEYS = [
  'nobicare_token',
  'hospital_access_token',
  'nobicare_role',
  'medmind_role',
  'nobicare_user',
  'hospital_active_user',
  'hospital_active_patient_mrn',
];




const parseJSON = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};




export function readStoredSession() {
  const token =
    localStorage.getItem('nobicare_token') || localStorage.getItem('hospital_access_token');
  const role = (localStorage.getItem('nobicare_role') || '').trim().toLowerCase();




  if (!token || !VALID_ROLES.includes(role)) {
    return { token: null, role: null, user: null };
  }




  const user =
    parseJSON(localStorage.getItem('hospital_active_user')) ||
    parseJSON(localStorage.getItem('nobicare_user')) ||
    {};




  return { token, role, user };
}




export function writeStoredSession({ token, role, user }) {
  const cleanRole = (role || '').trim().toLowerCase();
  const safeUser = user || {};
  const mrn = safeUser.mrn || safeUser.MRN;




  // Role and user first, token last. Another tab never sees a new token with an old role.
  localStorage.setItem('nobicare_role', cleanRole);
  localStorage.setItem('medmind_role', cleanRole);
  localStorage.setItem('nobicare_user', JSON.stringify(safeUser));
  localStorage.setItem('hospital_active_user', JSON.stringify(safeUser));




  if (cleanRole === 'patient' && mrn) {
    localStorage.setItem('hospital_active_patient_mrn', mrn);
  } else {
    localStorage.removeItem('hospital_active_patient_mrn');
  }




  localStorage.setItem('nobicare_token', token);
  localStorage.setItem('hospital_access_token', token);
}




export function clearStoredSession() {
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
}




// ---------- Automatic stale-session reset (loop-guarded) ----------




const RESET_KEY = 'nobicare_auto_reset';   // per tab (sessionStorage)
const RESET_LIMIT = 2;                     // max automatic resets...
const RESET_WINDOW_MS = 60 * 1000;         // ...within this window
let resetInFlight = false;




function allowAutoReset() {
  const now = Date.now();
  let state = { count: 0, startedAt: now };
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESET_KEY) || 'null');
    if (saved && now - saved.startedAt < RESET_WINDOW_MS) {
      state = saved;
    }
  } catch {
    // Bad data is ignored and the counter starts fresh.
  }




  if (state.count >= RESET_LIMIT) return false;




  state.count += 1;
  sessionStorage.setItem(RESET_KEY, JSON.stringify(state));
  return true;
}




function resetStaleSession(reason) {
  if (resetInFlight) return;
  if (window.location.pathname === '/login') return;




  if (!allowAutoReset()) {
    console.warn(
      `Automatic sign-out paused after ${RESET_LIMIT} tries within a minute. Log out manually. Reason: ${reason}`
    );
    return;
  }




  resetInFlight = true;
  console.warn(`Signing out stale session. Reason: ${reason}`);
  clearStoredSession();
  window.location.replace('/login');
}




// ---------- Axios client ----------




const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});




// Automatic Bearer Token Interceptor
apiClient.interceptors.request.use(
  (config) => {
    const token =
      localStorage.getItem('nobicare_token') ||
      localStorage.getItem('hospital_access_token');




    // Send valid JWT token to FastAPI
    if (token && !token.startsWith('local-')) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);




// Response Interceptor: resets a stale session, then lets the page show its own error
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const detail = String(error.response?.data?.detail || '');
    const url = String(error.config?.url || '');
    const isLoginCall = url.includes('/api/auth/login');




    if (!isLoginCall && status === 401) {
      resetStaleSession('token rejected (401)');
    } else if (!isLoginCall && status === 403 && /only doctors/i.test(detail)) {
      resetStaleSession('role mismatch (403)');
    } else if (!isLoginCall && status === 403 && /account is inactive/i.test(detail)) {
      resetStaleSession('account suspended (403)');
    }




    return Promise.reject(error);
  }
);




// 1. Authentication Services
export const authService = {
  login: async (arg1, arg2) => {
    let username = '';
    let password = '';




    if (typeof arg1 === 'object' && arg1 !== null) {
      username = arg1.username || arg1.identifier;
      password = arg1.password;
    } else {
      username = arg1;
      password = arg2;
    }




    const payload = {
      username: (username || '').trim(),
      password: (password || '').trim(),
    };




    const response = await apiClient.post('/api/auth/login', payload);
    const data = response.data;
    const token = data.accessToken || data.access_token || data.token;




    if (token) {
      writeStoredSession({
        token,
        role: data.role || data.user?.role,
        user: data.user,
      });
    }




    return data;
  },
  getCurrentUser: async () => {
    const response = await apiClient.get('/api/auth/me');
    return response.data;
  },
  patientIntake: async (patientData) => {
    const response = await apiClient.post('/api/auth/intake', patientData);
    return response.data;
  },
  createPatientIntake: async (patientData) => {
    const response = await apiClient.post('/api/auth/intake', patientData);
    return response.data;
  },
  logout: () => {
    clearStoredSession();
  },
  // Logged-in user saves own profile to the database.
  // Body keys follow ProfileUpdateRequest in api_schemas.py. Fields not sent keep their value.
  // Returns { status, message, user } where user is the fresh profile from the server.
  updateMyProfile: async (profileData) => {
    const response = await apiClient.patch('/api/auth/me/profile', profileData);
    return response.data;
  },
  // Logged-in user changes own password. Body keys follow PasswordChangeRequest in api_schemas.py.
  // A wrong current password returns 400, so the session is not signed out.
  changeMyPassword: async (passwordData) => {
    const response = await apiClient.patch('/api/auth/me/password', passwordData);
    return response.data;
  },
};




// 2. Queue & OPD Token Services
export const queueService = {
  getTokenRequests: async (statusFilter) => {
    const params = statusFilter ? { statusFilter } : {};
    const response = await apiClient.get('/api/queue/requests', { params });
    return response.data;
  },
  getRequests: async (statusFilter) => {
    const params = statusFilter ? { statusFilter } : {};
    const response = await apiClient.get('/api/queue/requests', { params });
    return response.data;
  },
  createTokenRequest: async (requestData) => {
    const response = await apiClient.post('/api/queue/requests', requestData);
    return response.data;
  },
  createRequest: async (requestData) => {
    const response = await apiClient.post('/api/queue/requests', requestData);
    return response.data;
  },
  approveTokenRequest: async (requestId, payload) => {
    const response = await apiClient.post(
      `/api/queue/requests/${requestId}/approve`,
      payload
    );
    return response.data;
  },
  approveRequest: async (requestId, payload) => {
    const response = await apiClient.post(
      `/api/queue/requests/${requestId}/approve`,
      payload
    );
    return response.data;
  },
  rejectRequest: async (requestId) => {
    const response = await apiClient.post(
      `/api/queue/requests/${requestId}/reject`
    );
    return response.data;
  },
  getActiveQueue: async () => {
    const response = await apiClient.get('/api/queue/active');
    return response.data;
  },
  getPatientQueue: async (mrn) => {
    const response = await apiClient.get(`/api/queue/patient/${mrn}`);
    return response.data;
  },
  getPatientToken: async (mrn) => {
    const response = await apiClient.get(`/api/queue/patient/${mrn}`);
    return response.data;
  },
  getPatientQueueStatus: async (mrn) => {
    const response = await apiClient.get(`/api/queue/patient/${mrn}`);
    return response.data;
  },
  updateQueueStatus: async (queueId, status) => {
    const response = await apiClient.patch(`/api/queue/${queueId}/status`, {
      status,
    });
    return response.data;
  },
  updateStatus: async (queueId, status) => {
    const response = await apiClient.patch(`/api/queue/${queueId}/status`, {
      status,
    });
    return response.data;
  },
};




// 3. Clinical, Vitals & Prescription Services
export const clinicalService = {
  getPatientEncounters: async (mrn) => {
    const response = await apiClient.get(
      `/api/clinical/encounters/patient/${mrn}`
    );
    return response.data;
  },
  getEncountersByPatient: async (mrn) => {
    const response = await apiClient.get(
      `/api/clinical/encounters/patient/${mrn}`
    );
    return response.data;
  },
  createEncounter: async (encounterData) => {
    const response = await apiClient.post(
      '/api/clinical/encounters',
      encounterData
    );
    return response.data;
  },
  finalizeEncounter: async (encounterData) => {
    const response = await apiClient.post(
      '/api/clinical/encounters',
      encounterData
    );
    return response.data;
  },
  // Vitals history: GET /api/clinical/vitals?mrn=...&admission_id=...
  // Backend returns newest first. admissionId is optional.
  getPatientVitals: async (mrn, admissionId = null) => {
    const params = { mrn };
    if (admissionId) params.admission_id = admissionId;
    const response = await apiClient.get('/api/clinical/vitals', { params });
    return response.data;
  },
  logPatientVitals: async (vitalsData) => {
    const response = await apiClient.post(
      '/api/clinical/vitals',
      vitalsData
    );
    return response.data;
  },
  // Prescriptions history: GET /api/clinical/prescriptions?mrn=...
  getPatientPrescriptions: async (mrn) => {
    const response = await apiClient.get('/api/clinical/prescriptions', {
      params: { mrn },
    });
    return response.data;
  },
  addPatientPrescription: async (rxData) => {
    const response = await apiClient.post(
      '/api/clinical/prescriptions',
      rxData
    );
    return response.data;
  },
  togglePrescriptionTaken: async (rxId) => {
    const response = await apiClient.patch(
      `/api/clinical/prescriptions/${rxId}/taken`
    );
    return response.data;
  },
};




// 4. AI & Diagnostics Services
export const aiService = {
  predictDifferential: async (symptomsPayload) => {
    const payload = Array.isArray(symptomsPayload)
      ? { symptoms: symptomsPayload }
      : symptomsPayload;
    const response = await apiClient.post(
      '/api/ai/predict-differential',
      payload
    );
    return response.data;
  },
  uploadLabReport: async (formDataOrMrn, patientName, file) => {
    let form = formDataOrMrn;
    if (!(formDataOrMrn instanceof FormData)) {
      form = new FormData();
      form.append('mrn', formDataOrMrn);
      form.append('patient_name', patientName);
      form.append('file', file);
    }
    const response = await apiClient.post('/api/ai/lab-upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  getPatientLabReports: async (mrn) => {
    const response = await apiClient.get(`/api/ai/lab-reports/${mrn}`);
    return response.data;
  },
  getLabReportsByPatient: async (mrn) => {
    const response = await apiClient.get(`/api/ai/lab-reports/${mrn}`);
    return response.data;
  },
  copilotChat: async (chatPayload) => {
    const payload =
      typeof chatPayload === 'string'
        ? { message: chatPayload }
        : chatPayload;
    const response = await apiClient.post('/api/ai/chat', payload);
    return response.data;
  },
  chat: async (message, patientMrn = null) => {
    const response = await apiClient.post('/api/ai/chat', {
      message,
      patientMrn,
    });
    return response.data;
  },
};




// 5. Operations & Resource Services
export const opsService = {
  getHospitalKpis: async () => {
    const response = await apiClient.get('/api/ops/stats');
    return response.data;
  },
  getHospitalStats: async () => {
    const response = await apiClient.get('/api/ops/stats');
    return response.data;
  },
  getKpis: async () => {
    const response = await apiClient.get('/api/ops/kpis');
    return response.data;
  },
  getStats: async () => {
    const response = await apiClient.get('/api/ops/stats');
    return response.data;
  },
  getDoctorsOnDuty: async () => {
    const response = await apiClient.get('/api/ops/doctors-on-duty');
    return response.data;
  },
  getBeds: async () => {
    const response = await apiClient.get('/api/ops/beds');
    return response.data;
  },
  getHospitalBeds: async () => {
    const response = await apiClient.get('/api/ops/beds');
    return response.data;
  },
  releaseBed: async (bedId) => {
    const response = await apiClient.post(`/api/ops/beds/release/${bedId}`);
    return response.data;
  },
  getPatientAdmission: async (mrn) => {
    const response = await apiClient.get(`/api/ops/admissions/patient/${mrn}`);
    return response.data;
  },
  getActiveAdmissions: async () => {
    const response = await apiClient.get('/api/ops/admissions/active');
    return response.data;
  },
  getOpdTokens: async () => {
    const response = await apiClient.get('/api/ops/opd-tokens');
    return response.data;
  },
  getFinancialLedger: async () => {
    const response = await apiClient.get('/api/ops/financial-ledger');
    return response.data;
  },




  // Admissions (doctor only for writes and orders)
  // One-step admit: admission + consultation + deposit + orders + tests + token close
  admitPatient: async (admitData) => {
    const response = await apiClient.post('/api/ops/admissions/admit', admitData);
    return response.data;
  },
  getAdmissionHistory: async (mrn) => {
    const response = await apiClient.get(`/api/ops/admissions/history/${mrn}`);
    return response.data;
  },
  getAdmissionOrders: async (admissionId) => {
    const response = await apiClient.get(
      `/api/ops/admissions/${admissionId}/orders`
    );
    return response.data;
  },
  addAdmissionOrder: async (admissionId, orderData) => {
    const response = await apiClient.post(
      `/api/ops/admissions/${admissionId}/orders`,
      orderData
    );
    return response.data;
  },
  stopAdmissionOrder: async (orderId) => {
    const response = await apiClient.post(
      `/api/ops/admissions/orders/${orderId}/stop`
    );
    return response.data;
  },
  getAdmissionBill: async (admissionId) => {
    const response = await apiClient.get(
      `/api/ops/admissions/${admissionId}/bill`
    );
    return response.data;
  },
  getPriceList: async (itemType) => {
    const params = itemType ? { item_type: itemType } : {};
    const response = await apiClient.get('/api/ops/price-list', { params });
    return response.data;
  },




  // OPD orders suggested by the doctor during consultation.
  // They are charged on the OPD visit bill (or on the admission bill if the token is admitted).
  getOpdTokenOrders: async (tokenId) => {
    const response = await apiClient.get(`/api/ops/opd-tokens/${tokenId}/orders`);
    return response.data;
  },
  addOpdOrder: async (tokenId, orderData) => {
    const response = await apiClient.post(
      `/api/ops/opd-tokens/${tokenId}/orders`,
      orderData
    );
    return response.data;
  },
  deleteOpdOrder: async (orderId) => {
    const response = await apiClient.delete(`/api/ops/opd-orders/${orderId}`);
    return response.data;
  },
};




// 6. Symptom Checker Masters (pick-only lists for diagnoses and symptoms)
export const mastersService = {
  getDiseases: async (q = '') => {
    const response = await apiClient.get('/api/masters/diseases', {
      params: { q },
    });
    return response.data;
  },
  getSymptoms: async (q = '') => {
    const response = await apiClient.get('/api/masters/symptoms', {
      params: { q },
    });
    return response.data;
  },
};




// 7. Admin Payment Masters (payment methods and types, read and saved in the database)
// Nothing is deleted. Turn items off with isActive: false.
export const paymentMasterService = {
  getPaymentMasters: async () => {
    const response = await apiClient.get('/api/ops/payment-masters');
    return response.data;
  },
  createPaymentMethod: async (methodData) => {
    const response = await apiClient.post(
      '/api/ops/payment-masters/methods',
      methodData
    );
    return response.data;
  },
  updatePaymentMethod: async (code, methodData) => {
    const response = await apiClient.patch(
      `/api/ops/payment-masters/methods/${code}`,
      methodData
    );
    return response.data;
  },
  createPaymentType: async (code, typeData) => {
    const response = await apiClient.post(
      `/api/ops/payment-masters/methods/${code}/types`,
      typeData
    );
    return response.data;
  },
  updatePaymentType: async (code, typeId, typeData) => {
    const response = await apiClient.patch(
      `/api/ops/payment-masters/methods/${code}/types/${typeId}`,
      typeData
    );
    return response.data;
  },
};




// 8. Admin Ward & Bed Masters (live wards and beds, saved in the database)
// Bed edit and delete only work while the bed is VACANT. Delete also needs no admission history.
export const wardMasterService = {
  getWardMasters: async () => {
    const response = await apiClient.get('/api/ops/ward-masters');
    return response.data;
  },
  createWard: async (name) => {
    const response = await apiClient.post('/api/ops/ward-masters/wards', { name });
    return response.data;
  },
  renameWard: async (wardId, name) => {
    const response = await apiClient.patch(
      `/api/ops/ward-masters/wards/${wardId}`,
      { name }
    );
    return response.data;
  },
  deleteWard: async (wardId) => {
    const response = await apiClient.delete(`/api/ops/ward-masters/wards/${wardId}`);
    return response.data;
  },
  createBed: async (bedData) => {
    const response = await apiClient.post('/api/ops/ward-masters/beds', bedData);
    return response.data;
  },
  updateBed: async (bedId, bedData) => {
    const response = await apiClient.patch(
      `/api/ops/ward-masters/beds/${bedId}`,
      bedData
    );
    return response.data;
  },
  deleteBed: async (bedId) => {
    const response = await apiClient.delete(`/api/ops/ward-masters/beds/${bedId}`);
    return response.data;
  },
};




// 9. Admin Price List Masters (medicines, injections, IV fluids and tests)
// Nothing is deleted. Turn items off with isActive: false.
// TEST rows: only the price and on/off can change. Names and units are fixed.
export const priceMasterService = {
  getPriceMasters: async (itemType) => {
    const params = itemType ? { item_type: itemType } : {};
    const response = await apiClient.get('/api/ops/price-masters', { params });
    return response.data;
  },
  createPriceItem: async (itemData) => {
    const response = await apiClient.post('/api/ops/price-masters', itemData);
    return response.data;
  },
  updatePriceItem: async (itemId, itemData) => {
    const response = await apiClient.patch(
      `/api/ops/price-masters/${itemId}`,
      itemData
    );
    return response.data;
  },
};




// 10. Admin Diseases & Symptoms Masters (includes inactive rows)
// Symptom original names are locked after creation. Only the display name and on/off can change.
// Disease ICD-10 codes are typed by a person only.
export const clinicalMasterService = {
  getDiseaseMasters: async () => {
    const response = await apiClient.get('/api/ops/clinical-masters/diseases');
    return response.data;
  },
  createDisease: async (diseaseData) => {
    const response = await apiClient.post(
      '/api/ops/clinical-masters/diseases',
      diseaseData
    );
    return response.data;
  },
  updateDisease: async (diseaseId, diseaseData) => {
    const response = await apiClient.patch(
      `/api/ops/clinical-masters/diseases/${diseaseId}`,
      diseaseData
    );
    return response.data;
  },
  getSymptomMasters: async () => {
    const response = await apiClient.get('/api/ops/clinical-masters/symptoms');
    return response.data;
  },
  createSymptom: async (symptomData) => {
    const response = await apiClient.post(
      '/api/ops/clinical-masters/symptoms',
      symptomData
    );
    return response.data;
  },
  updateSymptom: async (symptomId, symptomData) => {
    const response = await apiClient.patch(
      `/api/ops/clinical-masters/symptoms/${symptomId}`,
      symptomData
    );
    return response.data;
  },
};




// 11. Custom Billing (admin manages the list; receptionist adds lines to bills)
// Nothing is deleted. Turn items off with isActive: false.
// Bill lines take the item name and default price. The receptionist can change the price on the line.
export const customBillingService = {
  // Admin: every item, including turned-off ones
  getCustomItems: async () => {
    const response = await apiClient.get('/api/ops/custom-billing');
    return response.data;
  },
  // Receptionist: active items only, for the picker on a bill
  getActiveCustomItems: async () => {
    const response = await apiClient.get('/api/ops/custom-billing/active');
    return response.data;
  },
  createCustomItem: async (itemData) => {
    const response = await apiClient.post('/api/ops/custom-billing', itemData);
    return response.data;
  },
  updateCustomItem: async (itemId, itemData) => {
    const response = await apiClient.patch(
      `/api/ops/custom-billing/${itemId}`,
      itemData
    );
    return response.data;
  },
  // Receptionist: add a custom line to an admission bill. Body: { customItemId, price? }
  addCustomLineToAdmission: async (admissionId, lineData) => {
    const response = await apiClient.post(
      `/api/ops/admissions/${admissionId}/custom-items`,
      lineData
    );
    return response.data;
  },
  // Receptionist: add a custom line to an OPD visit bill. Body: { customItemId, price? }
  addCustomLineToOpdVisit: async (tokenId, lineData) => {
    const response = await apiClient.post(
      `/api/ops/opd-visits/${tokenId}/custom-items`,
      lineData
    );
    return response.data;
  },
  // Receptionist: change the price on an admission custom line. Body: { price }
  changeAdmissionCustomPrice: async (orderId, price) => {
    const response = await apiClient.patch(
      `/api/ops/admissions/orders/${orderId}/custom-price`,
      { price }
    );
    return response.data;
  },
  // Receptionist: change the price on an OPD custom line. Body: { price }
  changeOpdCustomPrice: async (orderId, price) => {
    const response = await apiClient.patch(
      `/api/ops/opd-orders/${orderId}/custom-price`,
      { price }
    );
    return response.data;
  },
};




// 12. Admission Advance (admin sets one fixed amount; zero turns it off)
// Applies to admissions made after the change.
export const admissionAdvanceService = {
  getAdmissionAdvance: async () => {
    const response = await apiClient.get('/api/ops/admission-advance');
    return response.data;
  },
  setAdmissionAdvance: async (amount) => {
    const response = await apiClient.put('/api/ops/admission-advance', { amount });
    return response.data;
  },
};




// 13. Staff & Patient Accounts (admin lists accounts, adds staff, edits details, sets temporary passwords,
// sets doctor OPD fees, activates or suspends any account)
// Patients are created only at reception intake, never here.
// The server makes the password hash and the staff ID.
export const adminUserService = {
  // Admin: admin, doctor, receptionist and patient accounts
  getAccounts: async () => {
    const response = await apiClient.get('/api/ops/staff-users');
    return response.data;
  },
  // Admin: body { fullName, email, password, role, specialty?, chamber? }
  // role is admin, doctor or receptionist only
  createStaffAccount: async (accountData) => {
    const response = await apiClient.post('/api/ops/staff-users', accountData);
    return response.data;
  },
  // Admin: body { isActive: true | false }
  setAccountStatus: async (userId, isActive) => {
    const response = await apiClient.patch(
      `/api/ops/staff-users/${userId}/status`,
      { isActive }
    );
    return response.data;
  },
  // Admin: set a doctor's OPD fee. Must be above 0 and at most 999999.99.
  // Body: { opdFee }
  setDoctorOpdFee: async (userId, opdFee) => {
    const response = await apiClient.patch(
      `/api/ops/staff-users/${userId}/opd-fee`,
      { opdFee }
    );
    return response.data;
  },
  // Admin: edit account details. Body fields (all optional, camelCase):
  // fullName, email, username, phone, role, specialty, chamber,
  // gender, dob, emergencyContact, address, attendantName, attendantRelation, attendantPhone
  // Staff: email is required. Patients: email may be blank, phone is required.
  // Patients cannot change role. Your own account cannot change role.
  // Changing a doctor to another role clears specialty, chamber and OPD fee.
  updateAccountDetails: async (userId, detailsData) => {
    const response = await apiClient.patch(
      `/api/ops/staff-users/${userId}/details`,
      detailsData
    );
    return response.data;
  },
  // Admin: set a temporary password for any account. Minimum 8 characters.
  // Only the hash is saved. The user must change it at next login (enforced in a later round).
  // Body: { temporaryPassword }
  setAccountTemporaryPassword: async (userId, temporaryPassword) => {
    const response = await apiClient.patch(
      `/api/ops/staff-users/${userId}/temporary-password`,
      { temporaryPassword }
    );
    return response.data;
  },
};


export default apiClient;