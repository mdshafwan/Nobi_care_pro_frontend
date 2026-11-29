import apiClient from './api';

export const patientService = {
  // Live phone search. Returns an array of matching patients (possibly empty).
  searchByPhone: async (phone) => {
    const response = await apiClient.get('/api/patients/search', {
      params: { phone },
    });
    return response.data;
  },
};

export default patientService;