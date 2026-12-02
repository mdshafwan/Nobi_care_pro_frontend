import apiClient from './api';



export function billingErrorMessage(err, fallback = 'Something went wrong.') {
  const detail = err?.response?.data?.detail;


  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }


  if (Array.isArray(detail) && detail.length) {
    const messages = detail
      .map((d) => d?.msg)
      .filter(Boolean)
      .join('; ');
    return messages || fallback;
  }


  if (!err?.response) {
    return 'Cannot reach the backend. Check that uvicorn is running on port 8000.';
  }


  if (err.response.status === 403) {
    return 'Your account cannot do this.';
  }


  return fallback;
}



export const billingService = {
  async getOptions() {
    const res = await apiClient.get('/api/ops/billing/options');
    return res.data;
  },


  async listAdmissions() {
    const res = await apiClient.get('/api/ops/billing/admissions');
    return res.data;
  },


  async listOpdVisits() {
    const res = await apiClient.get('/api/ops/billing/opd-visits');
    return res.data;
  },


  async listHistory() {
    const res = await apiClient.get('/api/ops/billing/history');
    return res.data;
  },


  async getBill(admissionId) {
    const res = await apiClient.get(`/api/ops/admissions/${admissionId}/bill`);
    return res.data;
  },


  async getOpdBill(tokenId) {
    const res = await apiClient.get(`/api/ops/opd-visits/${tokenId}/bill`);
    return res.data;
  },


  async removeAdmissionLine(orderId, reason) {
    const res = await apiClient.post(
      `/api/ops/admissions/orders/${orderId}/remove-from-bill`,
      { reason }
    );
    return res.data;
  },


  async removeOpdLine(orderId, reason) {
    const res = await apiClient.post(
      `/api/ops/opd-orders/${orderId}/remove-from-bill`,
      { reason }
    );
    return res.data;
  },


  // Payments are lines: [{ method, amount, reference?, paymentTypeId? }].
  // Each line can be a part payment. An empty list is only accepted when nothing is due.
  async recordAdmissionPayments(admissionId, payments) {
    const res = await apiClient.post(
      `/api/ops/admissions/${admissionId}/payments`,
      { payments }
    );
    return res.data;
  },


  async recordOpdPayments(tokenId, payments) {
    const res = await apiClient.post(
      `/api/ops/opd-visits/${tokenId}/payments`,
      { payments }
    );
    return res.data;
  },


  // Custom billing items. The receptionist picks from the active list only.
  async listActiveCustomItems() {
    const res = await apiClient.get('/api/ops/custom-billing/active');
    return res.data;
  },


  // price is optional. Leave it out to use the item's default price.
  async addCustomItemToAdmission(admissionId, customItemId, price) {
    const body = { customItemId };
    if (price !== undefined && price !== null) {
      body.price = price;
    }
    const res = await apiClient.post(
      `/api/ops/admissions/${admissionId}/custom-items`,
      body
    );
    return res.data;
  },


  async addCustomItemToOpdVisit(tokenId, customItemId, price) {
    const body = { customItemId };
    if (price !== undefined && price !== null) {
      body.price = price;
    }
    const res = await apiClient.post(
      `/api/ops/opd-visits/${tokenId}/custom-items`,
      body
    );
    return res.data;
  },


  // Only allowed while no payment has been taken on the bill.
  async changeAdmissionCustomPrice(orderId, price) {
    const res = await apiClient.patch(
      `/api/ops/admissions/orders/${orderId}/custom-price`,
      { price }
    );
    return res.data;
  },


  async changeOpdCustomPrice(orderId, price) {
    const res = await apiClient.patch(
      `/api/ops/opd-orders/${orderId}/custom-price`,
      { price }
    );
    return res.data;
  },
};