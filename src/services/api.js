import axios from 'axios';


// lazy loading
// env live url 
// cors add --> (frontend to backend connectivity checking dude) verification 




const API_BASE_URL = 'http://localhost:8000';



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



// Response Interceptor for Error Handling
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      console.warn('Unauthorized request. Token may be expired.');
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
      localStorage.setItem('nobicare_token', token);
      localStorage.setItem('hospital_access_token', token);
      if (data.user) {
        localStorage.setItem('nobicare_user', JSON.stringify(data.user));
        localStorage.setItem('hospital_active_user', JSON.stringify(data.user));
      }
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
    localStorage.removeItem('nobicare_token');
    localStorage.removeItem('hospital_access_token');
    localStorage.removeItem('nobicare_user');
    localStorage.removeItem('hospital_active_user');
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
  getPatientPrescriptions: async (mrn) => {
    const response = await apiClient.get(
      `/api/clinical/prescriptions/patient/${mrn}`
    );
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



export default apiClient;