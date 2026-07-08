import axios from 'axios';
import { useAuthStore } from '../stores/authStore';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 120000, // 2 min for AI endpoints
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

// ─── Auth API ────────────────────────────────────────────────────────────────

export const authApi = {
  register: (name: string, email: string, password: string) =>
    api.post('/auth/register', { name, email, password }),
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  getMe: () => api.get('/auth/me'),
};

// ─── PDF API ─────────────────────────────────────────────────────────────────

export const pdfApi = {
  list: (search?: string) =>
    api.get('/pdfs', { params: search ? { search } : undefined }),
  get: (id: string) => api.get(`/pdfs/${id}`),
  upload: (file: File, onProgress?: (pct: number) => void) => {
    const formData = new FormData();
    formData.append('pdf', file);
    return api.post('/pdfs/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    });
  },
  delete: (id: string) => api.delete(`/pdfs/${id}`),
  rename: (id: string, name: string) => api.patch(`/pdfs/${id}/rename`, { name }),
  getStatus: (id: string) => api.get(`/pdfs/${id}/status`),
  getFileUrl: (id: string) => `/api/pdfs/${id}/file`,
  /** Binary download — may be intercepted by download managers (IDM) in some browsers */
  downloadFile: (id: string) =>
    api.post(
      `/pdfs/${id}/fetch`,
      {},
      {
        responseType: 'arraybuffer',
        headers: {
          Accept: 'application/octet-stream',
          'Cache-Control': 'no-cache',
          'X-Requested-With': 'XMLHttpRequest',
        },
      }
    ),
  /** JSON/base64 transport — reliable when download managers intercept binary responses */
  downloadFileData: (id: string) => api.post(`/pdfs/${id}/data`, {}),
};

// ─── AI API ──────────────────────────────────────────────────────────────────

export const aiApi = {
  chat: (pdfId: string, message: string, history: Array<{ role: string; content: string }>) =>
    api.post('/ai/chat', { pdfId, message, history }),
  getChatHistory: (pdfId: string) => api.get(`/ai/chat/${pdfId}/history`),
  clearChatHistory: (pdfId: string) => api.delete(`/ai/chat/${pdfId}/history`),
  summarize: (pdfId: string, type: 'short' | 'detailed' | 'bullet') =>
    api.post('/ai/summary', { pdfId, type }),
  generateMindMap: (pdfId: string) => api.post('/ai/mindmap', { pdfId }),
  generatePodcast: (pdfId: string) => api.post('/ai/podcast', { pdfId }),
  generateQuiz: (pdfId: string, count?: number) => api.post('/ai/quiz', { pdfId, count }),
};
