import apiClient from './api';



// Reads the backend's "detail" message so the toast shows the real reason.
export const errorMessage = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return fallback;
};



export const careService = {
  listThreads: async () => {
    const response = await apiClient.get('/api/care/threads');
    return response.data;
  },
  getThreadMessages: async (threadId) => {
    const response = await apiClient.get(`/api/care/threads/${threadId}/messages`);
    return response.data;
  },
  markThreadRead: async (threadId) => {
    const response = await apiClient.post(`/api/care/threads/${threadId}/read`);
    return response.data;
  },
  sendMessage: async (threadId, body) => {
    const response = await apiClient.post(`/api/care/threads/${threadId}/messages`, { body });
    return response.data;
  },
  saveMessage: async (messageId) => {
    const response = await apiClient.post(`/api/care/messages/${messageId}/save`);
    return response.data;
  },
  getStaffRecipients: async () => {
    const response = await apiClient.get('/api/care/staff-recipients');
    return response.data;
  },
  openStaffThread: async (recipientUserId) => {
    const response = await apiClient.post('/api/care/staff-threads', {
      recipient_user_id: recipientUserId,
    });
    return response.data;
  },
  deleteThread: async (threadId) => {
    const response = await apiClient.delete(`/api/care/threads/${threadId}`);
    return response.data;
  },
};



export default careService;