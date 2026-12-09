import { BarangayTenant, ResolutionRecord, SystemAuditLog, YouthProfile } from '../types';

export interface AnnouncementPayload {
  title: string;
  content: string;
  what?: string | null;
  where?: string | null;
  when?: string | null;
  hashtags: string;
  category: 'Opportunity' | 'Notice' | 'Emergency' | 'Event';
  status: 'draft' | 'published';
  image_path?: string | null;
  image_urls?: string[];
  image?: {
    file_name: string;
    content_type: 'image/jpeg' | 'image/png';
    file_base64: string;
  };
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'https://kabisig-backend.vercel.app/api'
).replace(/\/+$/, '');

export interface SystemNotification {
  id: string;
  notification_type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface PublicOfficialRosterEntry {
  full_name: string;
  official_role: string;
  avatar_url: string | null;
}

export interface PublicOfficialsGroup {
  barangay_name: string;
  officials: PublicOfficialRosterEntry[];
}

export function getFirstValidationError(error: unknown): string | null {
  const firstMessage = (candidate: unknown): string | null => {
    if (typeof candidate === 'string') return candidate.trim() || null;
    if (Array.isArray(candidate)) {
      return candidate.find((message): message is string => typeof message === 'string' && message.trim().length > 0) || null;
    }
    if (candidate && typeof candidate === 'object') {
      for (const value of Object.values(candidate)) {
        const message = firstMessage(value);
        if (message) return message;
      }
    }
    return null;
  };

  if (!error || typeof error !== 'object') return null;
  const root = error as Record<string, unknown>;
  const response = root.response && typeof root.response === 'object'
    ? root.response as Record<string, unknown>
    : null;
  const data = response?.data && typeof response.data === 'object'
    ? response.data as Record<string, unknown>
    : null;

  return firstMessage(data?.errors)
    || firstMessage(root.errors)
    || firstMessage(root.details)
    || firstMessage(root.error)
    || firstMessage(error);
}

function toResolutionRecord(poll: any): ResolutionRecord {
  const description = String(poll.description || '');
  const lines = description.split('\n');
  const numberLine = lines.find(line => line.startsWith('Resolution Number: '));
  const authorLine = lines.find(line => line.startsWith('Proposed by: '));
  const votes = poll.vote_counts || {};
  return {
    id: poll.id,
    tenant_id: poll.tenant_id,
    end_date: poll.end_date,
    resolutionNumber: numberLine?.replace('Resolution Number: ', '') || `POLL-${String(poll.id).slice(0, 8)}`,
    author: authorLine?.replace('Proposed by: ', '') || '',
    title: poll.question,
    content: description,
    options: Array.isArray(poll.options) ? poll.options : ['Support', 'Oppose'],
    status: !poll.is_active ? 'Archived' : new Date(poll.end_date) <= new Date() ? 'Closed' : 'Voting Open',
    validityPeriod: `${String(poll.start_date).slice(0, 10)} - ${String(poll.end_date).slice(0, 10)}`,
    votesSupport: Number(votes.support) || 0,
    votesOppose: Number(votes.oppose) || 0,
    votesAbstain: 0,
    votedUsers: Array.isArray(poll.voted_users) ? poll.voted_users : [],
    userVote: typeof poll.my_vote === 'string' ? poll.my_vote : null,
    dateCreated: poll.created_at || poll.start_date,
  };
}

class KabisigApiClient {
  private token: string | null = null;
  private refreshToken: string | null = null;
  private refreshInFlight: Promise<boolean> | null = null;
  private invalidating = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('kabisig_token');
      this.refreshToken = localStorage.getItem('kabisig_refresh_token');
    }
  }

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem('kabisig_token', token);
      } else {
        localStorage.removeItem('kabisig_token');
        this.setRefreshToken(null);
      }
    }
  }

  private setRefreshToken(token: string | null) {
    this.refreshToken = token;
    if (typeof window !== 'undefined') {
      if (token) localStorage.setItem('kabisig_refresh_token', token);
      else localStorage.removeItem('kabisig_refresh_token');
    }
  }

  getToken(): string | null {
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('kabisig_token');
    }
    return this.token;
  }

  private getRefreshToken(): string | null {
    if (typeof window !== 'undefined') {
      this.refreshToken = localStorage.getItem('kabisig_refresh_token');
    }
    return this.refreshToken;
  }

  private async refreshAccessToken(): Promise<boolean> {
    if (this.refreshInFlight) return this.refreshInFlight;
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return false;

    this.refreshInFlight = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok || !json.success || !json.data?.token || !json.data?.refreshToken) return false;
        this.setToken(json.data.token);
        this.setRefreshToken(json.data.refreshToken);
        return true;
      } catch {
        return false;
      }
    })();

    try {
      return await this.refreshInFlight;
    } finally {
      this.refreshInFlight = null;
    }
  }

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<{ success: boolean; status?: number; data?: T; message?: string; error?: any; details?: any; errors?: unknown }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    const makeHeaders = (token: string | null) => {
      const requestHeaders = { ...headers };
      if (token && !requestHeaders.Authorization) requestHeaders.Authorization = `Bearer ${token}`;
      return requestHeaders;
    };

    try {
      let response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: makeHeaders(this.getToken()),
      });

      if (response.status === 401 && endpoint !== '/auth/login' && !headers.Authorization) {
        if (await this.refreshAccessToken()) {
          response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers: makeHeaders(this.getToken()),
          });
        }
      }

      const json = await response.json().catch(() => ({}));
      if (response.status === 401) {
        if (endpoint === '/auth/login') {
          return {
            success: false,
            status: response.status,
            message: json.message || 'Invalid login credentials. Please check your email and password.',
            error: json.error || json.details || null,
            details: json.details,
            errors: json.errors ?? json.details,
          };
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        this.setToken(null);
        if (!this.invalidating && typeof window !== 'undefined') {
          this.invalidating = true;
          window.dispatchEvent(new CustomEvent('kabisig:auth-invalid'));
          window.setTimeout(() => { this.invalidating = false; }, 0);
        }
        throw new Error('UNAUTHORIZED');
      }
      if (!response.ok) {
        return {
          success: false,
          status: response.status,
          message: json.message || `Request failed with status ${response.status}`,
          error: json.error || json.details || null,
          details: json.details,
          errors: json.errors ?? json.details,
        };
      }

      return {
        success: true,
        status: response.status,
        data: json.data as T,
        message: json.message,
      };
    } catch (err: any) {
      if (err?.message === 'UNAUTHORIZED') {
        return {
          success: false,
          message: 'UNAUTHORIZED',
          error: err,
        };
      }
      console.warn(`API call failed for ${endpoint}:`, err.message);
      const isConnectionFailed = err?.name === 'TypeError' || err?.message === 'Failed to fetch';
      return {
        success: false,
        message: isConnectionFailed
          ? 'Network error: The KABISIG server is currently unreachable. Please check your internet connection and try again.'
          : (err.message || 'Network connection failed'),
        error: err,
      };
    }
  }

  // --- BARANGAY REGISTRY (27 Naga City Barangays) ---
  async getBarangays(): Promise<BarangayTenant[]> {
    try {
      const getPostgrestErrorMessage = (value: unknown): string | null => {
        if (!Array.isArray(value)) return null;
        const first = value[0];
        if (!first || typeof first !== 'object' || !('message' in first)) return null;
        return typeof first.message === 'string' ? first.message : null;
      };
      const token = this.getToken();
      const res = await this.request<BarangayTenant[]>('/barangays', {
        method: 'GET',
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      });
      const rawErrorMessage = getPostgrestErrorMessage(res);
      if (rawErrorMessage || Array.isArray(res)) {
        throw new Error(rawErrorMessage || 'Database error.');
      }
      if (res?.message === 'UNAUTHORIZED') {
        return [];
      }
      if (!res || !res.success) {
        throw new Error(res?.message || 'Failed to load the barangay registry.');
      }
      const dataErrorMessage = getPostgrestErrorMessage(res.data);
      if (dataErrorMessage) {
        throw new Error(dataErrorMessage);
      }
      if (!Array.isArray(res.data)) {
        throw new Error('The barangay registry response was invalid.');
      }
      return res.data;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        return [];
      }
      console.error('getBarangays Error:', err);
      throw new Error(err instanceof Error && err.message ? err.message : 'Network error. Please try again.');
    }
  }

  async getBarangay(id: string): Promise<BarangayTenant | null> {
    const res = await this.request<BarangayTenant>(`/barangays/${id}`, { method: 'GET' });
    if (!res.success) {
      throw new Error(res.message || 'Failed to load the barangay.');
    }
    return res.data || null;
  }

  async updateBarangaySettings(id: string, settings: Partial<BarangayTenant>): Promise<{ success: boolean; message?: string; error?: any }> {
    const res = await this.request(`/barangays/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
    return { success: res.success, message: res.message, error: res.error };
  }

  async assignChairperson(id: string, data: { full_name: string; email: string; phone?: string }): Promise<{ success: boolean; message?: string; error?: any }> {
    const res = await this.request(`/barangays/${id}/assign-chairperson`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return { success: res.success, message: res.message, error: res.error };
  }

  async assignChairpersonByEmail(barangayId: string, email: string): Promise<{ success: boolean; data?: any; message?: string; error?: any; details?: any }> {
    return await this.request('/admin/assign-chairperson', {
      method: 'POST',
      body: JSON.stringify({ barangay_id: barangayId, email }),
    });
  }

  async resendChairpersonInvitation(barangayId: string): Promise<{ success: boolean; data?: any; message?: string; error?: any; details?: any }> {
    return await this.request('/admin/resend-chairperson-invitation', {
      method: 'POST',
      body: JSON.stringify({ barangay_id: barangayId }),
    });
  }

  async transferChairmanship(barangayId: string, successorEmail: string, reason: string, notes?: string): Promise<{ success: boolean; message?: string; data?: any }> {
    return await this.request<any>('/admin/transfer-chairmanship', {
      method: 'POST',
      body: JSON.stringify({ barangay_id: barangayId, successor_email: successorEmail, reason, notes: notes || null }),
    });
  }

  async getRoleCapacity(barangayId: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/role-capacity/' + barangayId, { method: 'GET' });
  }

  async getAllOfficials(): Promise<{ success: boolean; data?: any[]; message?: string }> {
    const token = this.getToken();
    return await this.request<any[]>('/admin/all-officials', {
      method: 'GET',
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
  }

  async cancelChairpersonInvitation(barangayId: string): Promise<{ success: boolean; message?: string; data?: any }> {
    return await this.request<any>('/admin/cancel-chairperson-invitation', {
      method: 'POST',
      body: JSON.stringify({ barangay_id: barangayId }),
    });
  }

  async cancelSkOfficialInvitation(userId: string): Promise<{ success: boolean; message?: string; data?: any }> {
    return await this.request<any>('/admin/cancel-sk-official-invitation', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  }

  async getTransferHistory(barangayId: string): Promise<{ success: boolean; data?: any[]; message?: string }> {
    return await this.request<any[]>('/admin/chairperson-transfers/' + barangayId, { method: 'GET' });
  }

  async completeProfile(data: {
    full_name: string;
    first_name?: string;
    middle_name?: string | null;
    last_name?: string;
    suffix?: string | null;
    phone?: string;
    profile_pic?: string;
    birthdate: string;
    sex: string;
    address: string;
    password?: string;
    confirmPassword?: string;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    return await this.request('/users/complete-profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async setSkTotalBudget(barangayId: string, payload: { allocated_budget: number; fiscal_year?: number }): Promise<{ success: boolean; data?: { allocated_budget?: number; fiscal_year?: number }; message?: string }> {
    return await this.request(`/barangays/${barangayId}/sk-budget`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }
  async saveBarangayConfiguration(id: string, data: {
    chairperson?: string;
    chairpersonEmail?: string;
    contact?: string;
    youthPopulation?: number;
    allocatedBudget?: number;
    totalBudget?: number;
    status?: 'Active' | 'Inactive';
    logo?: string;
    logo_url?: string;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    return await this.request(`/barangays/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  // --- AUTHENTICATION & MULTI-TENANCY ---
  async getPublicPrograms(): Promise<any[]> {
    const res = await this.request<any>('/public/programs', { method: 'GET' });
    if (Array.isArray(res.data)) return res.data;
    return [];
  }

  async getPublicProgramBudget(program: {
    title: string;
    start_date: string;
    end_date: string;
    barangay_name: string;
  }): Promise<any | null> {
    const params = new URLSearchParams({
      title: program.title,
      start_date: program.start_date,
      end_date: program.end_date,
      barangay_name: program.barangay_name,
    });
    const res = await this.request<any>(`/public/programs/budget?${params.toString()}`, { method: 'GET' });
    if (!res.success) {
      throw new Error(res.message || 'Public program budget could not be loaded.');
    }
    return res.data || null;
  }

  // Panel rec #12: ID-based Profile Verification
  async uploadVerification(payload: { id_type: string; id_number: string; file_base64: string; file_name: string; mime_type: string; back_file_base64?: string; back_file_name?: string; back_mime_type?: string }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/verification/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getVerificationStatus(): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/verification/status', { method: 'GET' });
  }

  async updateVerificationStatus(userId: string, status: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/verification/' + userId, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  }

  async getYouthDirectory(): Promise<{ success: boolean; data?: any[]; message?: string }> {
    return await this.request<any[]>('/users/youth-directory', { method: 'GET' });
  }

  async getYouthRoster(): Promise<{
    success: boolean;
    data?: Array<{
      full_name: string;
      avatar_url: string | null;
      zone: string;
    }>;
    message?: string;
  }> {
    return await this.request('/users/youth-roster', { method: 'GET' });
  }

  async getUserVerification(userId: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/verification/' + userId, { method: 'GET' });
  }
  async getRestrictions(params?: { activeOnly?: boolean }): Promise<any[]> {
    const url = params?.activeOnly ? '/admin/restrictions?active_only=true' : '/admin/restrictions';
    const res = await this.request<any>(url, { method: 'GET' });
    if (Array.isArray(res.data)) return res.data;
    return [];
  }

  async clearRestriction(restrictionId: string, adminNotes?: string): Promise<{ success: boolean; message?: string; data?: any }> {
    return await this.request<any>('/admin/restrictions/' + restrictionId + '/clear', {
      method: 'PATCH',
      body: JSON.stringify({ admin_notes: adminNotes || null }),
    });
  }
  async getPublicAnnouncements(): Promise<any[]> {
    const res = await this.request<any[]>('/public/announcements', { method: 'GET' });
    if (!res.success || !res.data) return [];
    return Array.isArray(res.data) ? res.data : [];
  }

  async getPublicExpenses(): Promise<any[]> {
    const res = await this.request<any[]>('/public/expenses', { method: 'GET' });
    if (!res.success) {
      throw new Error(res.message || 'Failed to load public expense records.');
    }
    if (!Array.isArray(res.data)) {
      throw new Error('The public expense response was invalid.');
    }
    return res.data;
  }

  async getPublicFinancialSummary(): Promise<Array<{ category: string; total_amount: number }>> {
    const res = await this.request<Array<{ category: string; total_amount: number }>>(
      '/public/financial-summary',
      { method: 'GET' },
    );
    if (!res.success) {
      throw new Error(res.message || 'Failed to load the public financial summary.');
    }
    if (!Array.isArray(res.data)) {
      throw new Error('The public financial summary response was invalid.');
    }
    return res.data;
  }

  async inviteSkOfficial(barangayId: string, email: string, officialRole: string, name?: { first_name?: string | null; middle_name?: string | null; last_name?: string | null; suffix?: string | null }): Promise<{ success: boolean; message?: string; data?: any; error?: any; details?: any }> {
    return await this.request<any>('/admin/invite-sk-official', {
      method: 'POST',
      body: JSON.stringify({ barangay_id: barangayId, email, official_role: officialRole, ...(name || {}) }),
    });
  }

  async setupOfficialPassword(payload: {
    email: string;
    course?: string;
    school?: string;
    year?: string;
    youth_sector?: string;
    password: string;
    confirmPassword: string;
    full_name: string;
    first_name?: string;
    middle_name?: string | null;
    last_name?: string;
    suffix?: string | null;
    phone: string;
    birthdate: string;
    sex: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
    address: string;
    official_role: string;
    tenant_id: string;
  }, inviteAccessToken: string): Promise<{ success: boolean; message?: string; data?: any; errors?: unknown }> {
    const res = await this.request<{ token: string; refreshToken?: string }>('/auth/setup-official-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { Authorization: `Bearer ${inviteAccessToken}` },
    });
    if (res.success && res.data?.token) {
      this.setToken(res.data.token);
      this.setRefreshToken(res.data.refreshToken || null);
    }
    return res;
  }
  async getPublicDocuments(): Promise<any[]> {
    const res = await this.request<any[]>('/public/documents', { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Public disclosure documents could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The public documents endpoint returned an invalid response.');
    return res.data;
  }

  async getPublicOfficials(): Promise<PublicOfficialsGroup[]> {
    const res = await this.request<PublicOfficialsGroup[]>('/public/officials', { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Public officials could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The public officials endpoint returned an invalid response.');
    return res.data;
  }

  async getPublicDemographics(): Promise<any | null> {
    const res = await this.request<any>('/public/demographics', { method: 'GET' });
    return res.success && res.data ? res.data : null;
  }

  async getInventory(): Promise<any[]> {
    const res = await this.request<any[]>('/inventory', { method: 'GET' });
    if (!res.success || !res.data) return [];
    return Array.isArray(res.data) ? res.data : [];
  }

  async addInventoryItem(payload: any): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateInventoryItem(id: string, payload: any): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteInventoryItem(id: string): Promise<{ success: boolean; message?: string }> {
    return await this.request(`/inventory/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async notifyPasswordChange(email: string): Promise<{ success: boolean; message?: string }> {
    return this.request<any>('/auth/password-changed-notification', { method: 'POST', body: JSON.stringify({ email }) });
  }

  async requestPasswordReset(email: string): Promise<{ success: boolean; message?: string }> {
    return await this.request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async login(email: string, password: string): Promise<{ success: boolean; token?: string; user?: any; message?: string }> {
    const res = await this.request<{ token: string; refreshToken?: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (res.success && res.data?.token) {
      this.setToken(res.data.token);
      this.setRefreshToken(res.data.refreshToken || null);
      return { success: true, token: res.data.token, user: res.data.user, message: res.message };
    }
    return { success: false, message: res.message };
  }

  async checkChairpersonInvite(email: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/auth/check-chairperson-invite?email=${encodeURIComponent(email)}`, {
      method: 'GET',
    });
  }

  async setupChairpersonPassword(data: {
    email: string;
    course?: string;
    school?: string;
    year?: string;
    youth_sector?: string;
    password: string;
    confirmPassword: string;
    full_name?: string;
    first_name?: string;
    middle_name?: string | null;
    last_name?: string;
    suffix?: string | null;
    phone?: string | null;
    birthdate?: string;
    sex?: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
    address?: string;
  }, inviteAccessToken: string): Promise<{ success: boolean; token?: string; user?: any; message?: string; errors?: unknown }> {
    const res = await this.request<{ token: string; refreshToken?: string; user: any }>('/auth/setup-chairperson-password', {
      method: 'POST',
      body: JSON.stringify(data),
      headers: { Authorization: `Bearer ${inviteAccessToken}` },
    });

    if (res.success && res.data?.token) {
      this.setToken(res.data.token);
      this.setRefreshToken(res.data.refreshToken || null);
      return { success: true, token: res.data.token, user: res.data.user, message: res.message };
    }
    return { success: false, message: res.message || 'Password setup failed', errors: res.errors };
  }

  async registerYouth(payload: {
    email: string;
    course?: string;
    school?: string;
    year?: string;
    youth_sector?: string;
    password?: string;
    full_name: string;
    first_name?: string;
    middle_name?: string | null;
    last_name?: string;
    suffix?: string | null;
    barangay_id: string;
    phone?: string;
    profile_pic?: string;
    birthdate: string;
    sex: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
    address: string;
    zone?: string;
    guardian_name?: string | null;
    guardian_contact?: string | null;
    educational_status?: string;
    employment_status?: string;
    scholar_status?: string;
    scholarship_source?: 'Government' | 'Private' | 'Academic' | 'NGO' | 'Other';
    scholarship_source_detail?: string;
    civil_status?: string;
    marital_status?: string;
    is_pwd?: boolean;
    is_solo_parent?: boolean;
    is_registered_voter?: boolean;
    privacy_consent?: boolean;
    id_type?: string;
    id_number?: string;
    id_document_name?: string;
    id_document_mime?: string;
    id_document_base64?: string;
    id_back_document_name?: string;
    id_back_document_mime?: string;
    id_back_document_base64?: string;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    const body = {
      password: payload.password || 'KabisigYouth2026!',
      ...payload,
    };
    return await this.request('/auth/register-youth', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async registerOfficial(payload: {
    email: string;
    course?: string;
    school?: string;
    year?: string;
    youth_sector?: string;
    password?: string;
    full_name: string;
    barangay_id: string;
    role: string;
    phone?: string;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    const body = {
      password: payload.password || 'KabisigOfficial2026!',
      ...payload,
    };
    return await this.request('/auth/register-official', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async approveUser(userId: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/auth/approve-user', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  }

  async rejectUser(userId: string, reason: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/auth/reject-user', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, reason }),
    });
  }

  async bulkReviewYouth(
    userIds: string[],
    action: 'approve' | 'reject',
    reason?: string,
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/users/bulk-approve', {
      method: 'PUT',
      body: JSON.stringify({ user_ids: userIds, action, reason }),
    });
  }

  async uploadAvatar(base64: string, mime_type: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/users/upload-avatar', { method: 'POST', body: JSON.stringify({ base64, mime_type }) });
  }
  async lookupUser(identifier: string): Promise<{ success: boolean; status?: number; data?: any; message?: string }> {
    const query = new URLSearchParams({ identifier });
    const endpoint = `/admin/users/lookup?${query.toString()}`;
    return this.request<any>(endpoint, { method: 'GET' });
  }

  async resendYouthLoginLink(userId: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return this.request<any>(`/admin/users/${encodeURIComponent(userId)}/resend-youth-login-link`, { method: 'POST' });
  }

  async updateUserName(userId: string, payload: {
    full_name: string;
    first_name?: string;
    middle_name?: string;
    last_name?: string;
    suffix?: string;
    email?: string;
    phone?: string;
    birthdate?: string;
    address?: string;
    sex?: string;
    zone?: string;
    civil_status?: string;
    educational_status?: string;
    school?: string;
    course?: string;
    year_level?: string;
    employment_status?: string;
    scholar_status?: string;
    scholarship_type?: string;
    is_registered_voter?: boolean;
    reason?: string;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/admin/users/${encodeURIComponent(userId)}/update-name`, { method: 'PUT', body: JSON.stringify(payload) });
  }

  async getCurrentUser(): Promise<any> {
    const res = await this.request('/auth/me', { method: 'GET' });
    return res.success ? res.data : null;
  }

  async getAnnouncements(tenantId?: string): Promise<any[]> {
    const url = tenantId ? `/announcements?tenant_id=${encodeURIComponent(tenantId)}` : '/announcements';
    const res = await this.request<any[]>(url, { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Announcements could not be loaded.');
    return Array.isArray(res.data) ? res.data : [];
  }

  async createAnnouncement(payload: AnnouncementPayload): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/announcements', { method: 'POST', body: JSON.stringify(payload) });
  }

  async updateAnnouncement(id: string, payload: Partial<AnnouncementPayload>): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/announcements/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
  }

  async deleteAnnouncement(id: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async publishAnnouncementToFacebook(announcementId: string): Promise<{ success: boolean; data?: { id: string; post_id: string; post_url: string; posted_at: string; persisted: true }; message?: string; details?: { graph?: { code?: number; type?: string; message?: string } } }> {
    return await this.request('/social/facebook/publish', {
      method: 'POST',
      body: JSON.stringify({ announcement_id: announcementId }),
    });
  }

  async getFacebookIntegration(): Promise<{
    success: boolean;
    data?: { id: string; page_id: string; page_name: string; is_active: boolean; last_verified_at: string | null } | null;
    message?: string;
  }> {
    return await this.request('/social/facebook/integration', { method: 'GET' });
  }

  async testFacebookIntegration(pageId: string, pageAccessToken: string): Promise<{
    success: boolean;
    data?: { page_id: string; page_name: string };
    message?: string;
  }> {
    return await this.request('/social/facebook/integration/test', {
      method: 'POST',
      body: JSON.stringify({ page_id: pageId, page_access_token: pageAccessToken }),
    });
  }

  async connectFacebookIntegration(pageId: string, pageAccessToken: string): Promise<{
    success: boolean;
    data?: { id: string; page_id: string; page_name: string; is_active: boolean; last_verified_at: string | null };
    message?: string;
  }> {
    return await this.request('/social/facebook/integration', {
      method: 'POST',
      body: JSON.stringify({ page_id: pageId, page_access_token: pageAccessToken }),
    });
  }

  async disconnectFacebookIntegration(): Promise<{ success: boolean; message?: string }> {
    return await this.request('/social/facebook/integration', { method: 'DELETE' });
  }

  logout() {
    this.request('/auth/logout', { method: 'POST' }).catch(() => {});
    this.setToken(null);
  }

  // --- PROGRAMS ---
  async getPrograms(tenantId?: string): Promise<any[]> {
    const url = tenantId ? `/programs?tenant_id=${tenantId}` : '/programs';
    const res = await this.request<any[]>(url, { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Programs could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The programs endpoint returned an invalid response.');
    return res.data;
  }

  async createProgram(programData: any): Promise<{ success: boolean; status?: number; data?: any; message?: string }> {
    return await this.request('/programs', {
      method: 'POST',
      body: JSON.stringify(programData),
    });
  }

  async registerForProgram(programId: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/programs/${encodeURIComponent(programId)}/register`, {
      method: 'POST',
    });
  }

  async getMyProgramRegistrations(): Promise<any[] | null> {
    const res = await this.request<any[]>('/programs/registrations/mine', { method: 'GET' });
    return res.success && Array.isArray(res.data) ? res.data : null;
  }

  async getProgramRegistrations(programId: string): Promise<any[] | null> {
    const res = await this.request<any[]>(`/programs/${encodeURIComponent(programId)}/registrations`, { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Program registrations could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The program registrations endpoint returned an invalid response.');
    return res.data;
  }

  async getPolls(): Promise<ResolutionRecord[]> {
    const res = await this.request<any[]>('/polls', { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Polls could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The polls endpoint returned an invalid response.');
    return res.data.map(toResolutionRecord);
  }

  async createPoll(payload: {
    question: string;
    description: string;
    options: string[];
    start_date: string;
    end_date: string;
  }): Promise<{ success: boolean; data?: ResolutionRecord; message?: string }> {
    const res = await this.request<any>('/polls', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      success: res.success,
      data: res.success && res.data ? toResolutionRecord(res.data) : undefined,
      message: res.message,
    };
  }

  async voteOnPoll(pollId: string, voteChoice: string): Promise<{ success: boolean; data?: ResolutionRecord; message?: string }> {
    const res = await this.request<any>(`/polls/${encodeURIComponent(pollId)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ vote_choice: voteChoice }),
    });
    return {
      success: res.success,
      data: res.success && res.data ? toResolutionRecord(res.data) : undefined,
      message: res.message,
    };
  }

  async recordProgramAttendance(programId: string, qrPayload: string): Promise<{ success: boolean; data?: any; message?: string; details?: any; error?: any }> {
    return await this.request(`/programs/${encodeURIComponent(programId)}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ program_id: programId, qr_payload: qrPayload }),
    });
  }

  async getProgramAttendance(programId: string): Promise<any[] | null> {
    const res = await this.request<any[]>(`/programs/${encodeURIComponent(programId)}/attendance`, { method: 'GET' });
    if (!res.success) throw new Error(res.message || 'Program attendance could not be loaded.');
    if (!Array.isArray(res.data)) throw new Error('The program attendance endpoint returned an invalid response.');
    return res.data;
  }

  async getProgramAttendanceStats(programId: string): Promise<{ registeredCount: number; presentCount: number }> {
    const res = await this.request<{ registered_count: number; present_count: number }>(
      `/programs/${encodeURIComponent(programId)}/attendance/stats`,
      { method: 'GET' }
    );
    if (!res.success || !res.data) throw new Error(res.message || 'Program attendance statistics could not be loaded.');
    const registeredCount = Number(res.data.registered_count);
    const presentCount = Number(res.data.present_count);
    if (!Number.isInteger(registeredCount) || registeredCount < 0 || !Number.isInteger(presentCount) || presentCount < 0) {
      throw new Error('The program attendance statistics endpoint returned invalid counts.');
    }
    return { registeredCount, presentCount };
  }

  async updateProgram(id: string, programData: any): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/programs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(programData),
    });
  }

  async deleteProgram(id: string): Promise<{ success: boolean; message?: string }> {
    return await this.request(`/programs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  // --- DOCUMENTS ---
  async getDocuments(tenantId?: string): Promise<any[]> {
    const url = tenantId ? `/documents?tenant_id=${tenantId}` : '/documents';
    const res = await this.request<any[]>(url, { method: 'GET' });
    if (!res.success || res.data == null) return [];
    if (!Array.isArray(res.data)) throw new Error('The documents endpoint returned an invalid response.');
    return res.data;
  }

  async persistComplianceIssue(payload: {
    report_type: string;
    fiscal_year: number;
    status?: 'pending' | 'submitted' | 'approved' | 'rejected' | 'overdue';
    notes?: string;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/analytics/compliance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async persistBudgetAlert(payload: {
    alert_code: string;
    level: 'Critical' | 'Warning' | 'Info';
    message: string;
    link?: string;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/analytics/budget-alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getNotifications(): Promise<SystemNotification[]> {
    const res = await this.request<SystemNotification[]>('/notifications', { method: 'GET' });
    return res.success && Array.isArray(res.data) ? res.data : [];
  }

  async markNotificationRead(id: string): Promise<boolean> {
    const res = await this.request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    return res.success;
  }

  async sendNotification(payload: {
    user_id: string;
    title: string;
    message: string;
    notification_type?: string;
    link?: string | null;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  async markAllNotificationsRead(): Promise<boolean> {
    const res = await this.request('/notifications/read-all', { method: 'PATCH' });
    return res.success;
  }

  async getDocumentDownloadUrl(id: string): Promise<{ success: boolean; data?: { url: string; expires_in: number }; message?: string }> {
    return await this.request(`/documents/${encodeURIComponent(id)}/download`, { method: 'GET' });
  }

  async updateDocument(id: string, payload: {
    title?: string;
    description?: string;
    resolutionNumber?: string;
    document_type?: 'Resolutions' | 'Minutes' | 'Reports' | 'Vouchers';
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: payload.title,
        description: payload.description,
        resolution_number: payload.resolutionNumber,
        document_type: payload.document_type,
      }),
    });
  }

  async uploadDocument(payload: {
    title: string;
    description?: string;
    resolution_number?: string;
    document_type: 'Resolutions' | 'Minutes' | 'Reports' | 'Vouchers';
    file: File;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    const allowedTypes = new Set([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
    ]);
    const allowedExtensions = new Set(['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png']);
    const extension = payload.file.name.toLowerCase().split('.').pop() || '';
    if (payload.file.size < 1 || payload.file.size > 25 * 1024 * 1024) {
      return { success: false, message: 'Files must be between 1 byte and 25 MB.' };
    }
    if (!allowedTypes.has(payload.file.type) || !allowedExtensions.has(extension)) {
      return { success: false, message: 'Only PDF, Word (.doc/.docx), JPG, and PNG files are allowed.' };
    }
    const bytes = new Uint8Array(await payload.file.arrayBuffer());
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }

    return await this.request('/documents/upload', {
      method: 'POST',
      body: JSON.stringify({
        title: payload.title,
        description: payload.description,
        resolution_number: payload.resolution_number,
        document_type: payload.document_type,
        file_name: payload.file.name,
        content_type: payload.file.type || 'application/octet-stream',
        file_base64: btoa(binary),
      }),
    });
  }

  async approveDocument(id: string, feedback?: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/documents/${id}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ feedback }),
    });
  }

  async rejectDocument(id: string, feedback: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/documents/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ feedback }),
    });
  }

  // --- BUDGET & EXPENSES ---
  async allocateBudget(payload: {
    program_id?: string;
    fiscal_year: number;
    category: string;
    allocated_amount: number;
    description?: string;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request('/budget', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  async getBudgets(tenantId?: string, fiscalYear?: number): Promise<any[]> {
    const params = new URLSearchParams();
    if (fiscalYear) params.set('fiscal_year', String(fiscalYear));
    if (tenantId) params.set('tenant_id', tenantId);
    const url = `/budget?${params.toString()}`;
    const res = await this.request<any>(url, { method: 'GET' });
    if (res.success && res.data) {
      if (Array.isArray(res.data)) return res.data;
      if (Array.isArray(res.data.budgets)) return res.data.budgets;
      if (res.data.allocations && Array.isArray(res.data.allocations)) return res.data.allocations;
      return [res.data];
    }
    return [];
  }

  async getExpenses(tenantId?: string): Promise<any[]> {
    const url = tenantId ? `/budget/expenses?tenant_id=${tenantId}` : '/budget/expenses';
    const res = await this.request<any[]>(url, { method: 'GET' });
    if (!res.success || res.data == null) return [];
    if (!Array.isArray(res.data)) throw new Error('The expenses endpoint returned an invalid response.');
    return res.data;
  }

  async updateBudget(id: string, payload: { allocated_amount: number }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/budget/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteBudget(id: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/budget/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async recordExpense(payload: {
    budget_id: string;
    program_id?: string;
    title: string;
    description?: string;
    gross_amount: number;
    tax_type: 'VAT' | 'NON_VAT' | 'EXEMPT';
    tax_rate?: number;
    receipt_url?: string;
  }): Promise<{ success: boolean; data?: any; message?: string; error?: any }> {
    return await this.request('/budget/expense', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateExpense(id: string, payload: {
    budget_id: string;
    program_id?: string;
    title: string;
    description?: string;
    gross_amount: number;
    tax_type: 'VAT' | 'NON_VAT' | 'EXEMPT';
    tax_rate?: number;
    receipt_url?: string;
    expense_date?: string;
  }): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/budget/expense/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteExpense(id: string): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/budget/expense/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  // --- ANALYTICS ---
  async getBarangayAnalytics(tenantId?: string): Promise<any | null> {
    const url = tenantId ? `/analytics/barangay?tenant_id=${tenantId}` : '/analytics/barangay';
    const res = await this.request<any>(url, { method: 'GET' });
    return res.success && res.data ? res.data : null;
  }

  async getMyEngagementMetrics(): Promise<{ attendance_count: number; active_program_count: number } | null> {
    const res = await this.request<{ attendance_count: number; active_program_count: number }>('/analytics/my-engagement', { method: 'GET' });
    return res.success && res.data ? res.data : null;
  }

  async getFederationAnalytics(): Promise<any | null> {
    const res = await this.request<any>('/analytics/federation', { method: 'GET' });
    return res.success && res.data ? res.data : null;
  }

  async getFederationBudgetComparison(): Promise<Array<{ name: string; allocated: number; spent: number }>> {
    const res = await this.request<{ barangays: Array<{ name: string; allocated: number; spent: number }> }>(
      '/analytics/federation-budget-comparison',
      { method: 'GET' }
    );
    if (!res.success || !Array.isArray(res.data?.barangays)) {
      throw new Error(res.message || 'Federation budget totals could not be loaded.');
    }
    return res.data.barangays;
  }

  async getAuditLogs(limit = 200): Promise<SystemAuditLog[] | null> {
    const res = await this.request<SystemAuditLog[]>(`/admin/audit-logs?limit=${limit}`, { method: 'GET' });
    return res.success && Array.isArray(res.data) ? res.data : null;
  }

  // --- FEEDBACK ---
  async getFeedback(): Promise<any[]> {
    const res = await this.request<any>('/feedback', { method: 'GET' });
    if (!res.success || !res.data) throw new Error(res.message || 'Feedback could not be loaded.');
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.data.feedbacks)) return res.data.feedbacks;
    throw new Error('The feedback endpoint returned an invalid response.');
  }

  async submitFeedback(data: any): Promise<{ success: boolean; status?: number; data?: any; message?: string }> {
    return await this.request('/feedback', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async respondToFeedback(
    id: string,
    response: string,
    status: 'under_review' | 'resolved' | 'dismissed' = 'resolved'
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request(`/feedback/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ response, status }),
    });
  }

  // --- USER & RESIDENT PROFILES (DATABASE PERSISTENCE) ---
  async updateProfile(payload: any, userId?: string): Promise<{ success: boolean; data?: any; message?: string; error?: any; errors?: unknown; details?: unknown }> {
    return await this.request(userId ? ('/users/' + userId + '/profile') : '/users/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async updateUserEmail(payload: { target_user_id?: string; current_email?: string; new_email: string; reason: string }): Promise<{ success: boolean; message?: string }> {
    return await this.request<any>('/admin/update-user-email', { method: 'POST', body: JSON.stringify(payload) });
  }

  async requestEmailChange(new_email: string): Promise<{ success: boolean; message?: string }> {
    return await this.request<any>('/users/request-email-change', { method: 'POST', body: JSON.stringify({ new_email }) });
  }
  async acknowledgeWarning(): Promise<{ success: boolean; message?: string }> {
    return await this.request('/users/acknowledge-warning', { method: 'POST' });
  }
  async getComplianceRecords(): Promise<{ success: boolean; data?: any; message?: string }> {
    return await this.request<any>('/compliance', { method: 'GET' });
  }
  async getProfile(): Promise<{ success: boolean; data?: YouthProfile; message?: string }> {
    return await this.request<YouthProfile>('/users/profile', { method: 'GET' });
  }

  async getFederationPresident(): Promise<{ success: boolean; data?: { full_name: string }; message?: string }> {
    return await this.request<{ full_name: string }>('/users/federation-president', { method: 'GET' });
  }

  async getYouthProfiles(includeOfficials = false, scope?: 'all', tenantId?: string): Promise<{ data: YouthProfile[] | null; error: string | null }> {
    const params = new URLSearchParams();
    if (includeOfficials) params.set('include_officials', 'true');
    if (scope) params.set('scope', scope);
    if (tenantId) params.set('tenant_id', tenantId);
    const query = params.toString();
    const url = query ? `/users/youth-profiles?${query}` : '/users/youth-profiles';
    const res = await this.request<YouthProfile[]>(url, { method: 'GET' });
    if (!res.success) {
      return { data: null, error: res.message || 'Unable to load youth profiles.' };
    }
    if (!Array.isArray(res.data)) {
      return { data: null, error: 'The server returned an invalid youth profile response.' };
    }
    return { data: res.data, error: null };
  }

  async getYouthEngagementHistory(userId: string): Promise<{ success: boolean; data?: {
    registrations: any[];
    attendance: any[];
    feedback: any[];
  }; message?: string }> {
    return this.request(`/users/youth-profiles/${encodeURIComponent(userId)}/history`, { method: 'GET' });
  }

  async updateUserStatus(userId: string, status: string): Promise<{ success: boolean; message?: string }> {
    return await this.request(`/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }


  async getSuspendedUsers(): Promise<any[]> {
    const res = await this.request<any[]>('/users/suspended', { method: 'GET' });
    return res.success && Array.isArray(res.data) ? res.data : [];
  }

  async getEmailHistory(): Promise<{ success: boolean; data?: any[]; message?: string }> {
    return await this.request<any[]>('/admin/email-history', { method: 'GET' });
  }}

export const kabisigApi = new KabisigApiClient();
export default kabisigApi;
