import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpEvent, HttpHeaders, HttpParams, HttpRequest } from '@angular/common/http';
import { firstValueFrom, from, switchMap, type Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  DEFAULT_SITE_CONTENT,
  normalizeSiteContent,
  type AdminOverview,
  type ContactMessage,
  type DocumentStatus,
  type PortfolioAccessSettingsDTO,
  type PortfolioDocument,
  type PortfolioProject,
  type PortfolioVisibility,
  type PublicSiteResponse,
  type ResumeDocument,
  type ShareLinkAccessType,
  type ShareLinkDTO,
  type SiteContent,
} from '../models/portfolio.models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class PortfolioApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = environment.apiBaseUrl;

  readonly siteContent = signal<SiteContent>(DEFAULT_SITE_CONTENT);
  readonly projects = signal<PortfolioProject[]>([]);
  readonly recentDocuments = signal<PortfolioDocument[]>([]);
  readonly activeResume = signal<ResumeDocument | null>(null);
  readonly totalPublishedDocuments = signal<number>(0);
  readonly portfolioVisibility = signal<PortfolioVisibility>('public');
  readonly accessError = signal<{ code: string; message: string; shareLabel?: string } | null>(null);

  private activeShareToken: string | null =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('share') : null;
  readonly isSharedView = signal<boolean>(Boolean(this.activeShareToken));

  clearShareToken(): void {
    this.activeShareToken = null;
    this.isSharedView.set(false);
  }

  private async publicHeaders(): Promise<HttpHeaders> {
    let headers = new HttpHeaders();
    if (this.activeShareToken) {
      headers = headers.set('X-Share-Token', this.activeShareToken);
    }
    try {
      const token = await this.auth.getIdToken();
      headers = headers.set('Authorization', `Bearer ${token}`);
    } catch {
      // Public or anonymous visitor
    }
    return headers;
  }

  async refreshPublicSite(): Promise<void> {
    try {
      const headers = await this.publicHeaders();
      const data = await firstValueFrom(
        this.http.get<PublicSiteResponse & { visibility?: PortfolioVisibility }>(
          `${this.base}/api/public/site`,
          { headers },
        ),
      );
      this.accessError.set(null);
      this.siteContent.set(normalizeSiteContent(data.content));
      this.projects.set(data.projects);
      this.recentDocuments.set(data.recentDocuments);
      this.activeResume.set(data.activeResume);
      this.totalPublishedDocuments.set(data.totalPublishedDocuments);
      if (data.visibility) this.portfolioVisibility.set(data.visibility);
    } catch (err: unknown) {
      const httpErr = err as { status?: number; error?: { code?: string; error?: string; shareLabel?: string } };
      if (httpErr?.status === 403) {
        this.accessError.set({
          code: httpErr.error?.code || 'PRIVATE_PORTFOLIO',
          message: httpErr.error?.error || 'This portfolio is currently private.',
          shareLabel: httpErr.error?.shareLabel,
        });
      }
    }
  }

  async getPublishedDocuments(filters: {
    category?: string;
    search?: string;
    sort?: 'newest' | 'oldest' | 'title';
  }): Promise<{ documents: PortfolioDocument[] }> {
    const headers = await this.publicHeaders();
    let params = new HttpParams().set('sort', filters.sort ?? 'newest');
    if (filters.category && filters.category !== 'All') {
      params = params.set('category', filters.category);
    }
    if (filters.search?.trim()) {
      params = params.set('search', filters.search.trim());
    }
    return firstValueFrom(
      this.http.get<{ documents: PortfolioDocument[] }>(`${this.base}/api/public/documents`, {
        headers,
        params,
      }),
    );
  }

  async submitContactForm(payload: {
    name: string;
    email: string;
    company: string;
    subject: string;
    message: string;
  }): Promise<{ id: string; message: string }> {
    const headers = await this.publicHeaders();
    return firstValueFrom(
      this.http.post<{ id: string; message: string }>(`${this.base}/api/public/contact`, payload, {
        headers,
      }),
    );
  }

  private async authHeaders(): Promise<HttpHeaders> {
    const token = await this.auth.getIdToken();
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  async getAdminOverview(): Promise<AdminOverview> {
    const headers = await this.authHeaders();
    return firstValueFrom(this.http.get<AdminOverview>(`${this.base}/api/admin/overview`, { headers }));
  }

  async getAdminDocuments(filters: {
    category?: string;
    status?: string;
    search?: string;
  }): Promise<{ documents: PortfolioDocument[] }> {
    const headers = await this.authHeaders();
    let params = new HttpParams();
    if (filters.category && filters.category !== 'All') params = params.set('category', filters.category);
    if (filters.status && filters.status !== 'all') params = params.set('status', filters.status);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());
    return firstValueFrom(
      this.http.get<{ documents: PortfolioDocument[] }>(`${this.base}/api/admin/documents`, {
        headers,
        params,
      }),
    );
  }

  uploadDocumentWithProgress(formData: FormData): Observable<HttpEvent<{ document: PortfolioDocument }>> {
    return from(this.authHeaders()).pipe(
      switchMap((headers) => {
        const req = new HttpRequest('POST', `${this.base}/api/admin/documents`, formData, {
          headers,
          reportProgress: true,
        });
        return this.http.request<{ document: PortfolioDocument }>(req);
      }),
    );
  }

  async updateDocument(id: string, formData: FormData): Promise<{ document: PortfolioDocument }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.patch<{ document: PortfolioDocument }>(`${this.base}/api/admin/documents/${id}`, formData, {
        headers,
      }),
    );
  }

  async setDocumentStatus(id: string, status: DocumentStatus): Promise<{ document: PortfolioDocument }> {
    const fd = new FormData();
    fd.append('status', status);
    return this.updateDocument(id, fd);
  }

  async replaceDocumentPdf(id: string, file: File): Promise<{ document: PortfolioDocument }> {
    const headers = await this.authHeaders();
    const fd = new FormData();
    fd.append('pdf', file);
    return firstValueFrom(
      this.http.post<{ document: PortfolioDocument }>(
        `${this.base}/api/admin/documents/${id}/replace-pdf`,
        fd,
        { headers },
      ),
    );
  }

  async deleteDocument(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.delete(`${this.base}/api/admin/documents/${id}`, { headers }));
  }

  async getAdminProjects(): Promise<{ projects: PortfolioProject[] }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.get<{ projects: PortfolioProject[] }>(`${this.base}/api/admin/projects`, { headers }),
    );
  }

  async saveProject(id: string | null, formData: FormData): Promise<void> {
    const headers = await this.authHeaders();
    if (id) {
      await firstValueFrom(
        this.http.patch(`${this.base}/api/admin/projects/${id}`, formData, { headers }),
      );
    } else {
      await firstValueFrom(
        this.http.post(`${this.base}/api/admin/projects`, formData, { headers }),
      );
    }
  }

  async deleteProject(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.delete(`${this.base}/api/admin/projects/${id}`, { headers }));
  }

  async getAdminResumes(): Promise<{ resumes: ResumeDocument[] }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.get<{ resumes: ResumeDocument[] }>(`${this.base}/api/admin/resumes`, { headers }),
    );
  }

  async uploadResume(formData: FormData): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.post(`${this.base}/api/admin/resumes`, formData, { headers }));
  }

  async publishResume(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(
      this.http.post(`${this.base}/api/admin/resumes/${id}/publish`, {}, { headers }),
    );
  }

  async deleteResume(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.delete(`${this.base}/api/admin/resumes/${id}`, { headers }));
  }

  async getAdminSettings(): Promise<{ content: SiteContent }> {
    const headers = await this.authHeaders();
    const res = await firstValueFrom(
      this.http.get<{ content: SiteContent }>(`${this.base}/api/admin/settings`, { headers }),
    );
    return { content: normalizeSiteContent(res.content) };
  }

  async saveAdminSettings(content: SiteContent): Promise<{ content: SiteContent }> {
    const headers = await this.authHeaders();
    const res = await firstValueFrom(
      this.http.put<{ content: SiteContent }>(`${this.base}/api/admin/settings`, content, {
        headers,
      }),
    );
    return { content: normalizeSiteContent(res.content) };
  }

  async uploadHeroImage(file: File): Promise<{ content: SiteContent; heroImageUrl: string }> {
    const headers = await this.authHeaders();
    const fd = new FormData();
    fd.append('image', file);
    const res = await firstValueFrom(
      this.http.post<{ content: SiteContent; heroImageUrl: string }>(
        `${this.base}/api/admin/settings/hero-image`,
        fd,
        { headers },
      ),
    );
    return { content: normalizeSiteContent(res.content), heroImageUrl: res.heroImageUrl };
  }

  async resetHeroImage(): Promise<{ content: SiteContent; heroImageUrl: string }> {
    const headers = await this.authHeaders();
    const res = await firstValueFrom(
      this.http.delete<{ content: SiteContent; heroImageUrl: string }>(
        `${this.base}/api/admin/settings/hero-image`,
        { headers },
      ),
    );
    return { content: normalizeSiteContent(res.content), heroImageUrl: res.heroImageUrl };
  }

  async getAdminMessages(): Promise<{ messages: ContactMessage[] }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.get<{ messages: ContactMessage[] }>(`${this.base}/api/admin/messages`, { headers }),
    );
  }

  async markMessageRead(id: string, isRead: boolean): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(
      this.http.patch(`${this.base}/api/admin/messages/${id}`, { isRead }, { headers }),
    );
  }

  async deleteMessage(id: string): Promise<void> {
    const headers = await this.authHeaders();
    await firstValueFrom(this.http.delete(`${this.base}/api/admin/messages/${id}`, { headers }));
  }

  async getAdminAccessSettings(): Promise<PortfolioAccessSettingsDTO> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.get<PortfolioAccessSettingsDTO>(`${this.base}/api/admin/access`, { headers }),
    );
  }

  async setPortfolioVisibility(visibility: PortfolioVisibility): Promise<PortfolioAccessSettingsDTO> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.patch<PortfolioAccessSettingsDTO>(
        `${this.base}/api/admin/access/visibility`,
        { visibility },
        { headers },
      ),
    );
  }

  async createShareLink(payload: {
    label: string;
    accessType: ShareLinkAccessType;
    allowedEmails: string[];
    expiresAt: string | null;
  }): Promise<{ link: ShareLinkDTO; settings: PortfolioAccessSettingsDTO }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.post<{ link: ShareLinkDTO; settings: PortfolioAccessSettingsDTO }>(
        `${this.base}/api/admin/access/share-links`,
        payload,
        { headers },
      ),
    );
  }

  async toggleShareLinkRevoked(id: string, revoked: boolean): Promise<PortfolioAccessSettingsDTO> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.patch<PortfolioAccessSettingsDTO>(
        `${this.base}/api/admin/access/share-links/${id}`,
        { revoked },
        { headers },
      ),
    );
  }

  async deleteShareLink(id: string): Promise<PortfolioAccessSettingsDTO> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.delete<PortfolioAccessSettingsDTO>(
        `${this.base}/api/admin/access/share-links/${id}`,
        { headers },
      ),
    );
  }

  async changePassword(username: string, password: string): Promise<{ ok: boolean; username: string }> {
    const headers = await this.authHeaders();
    return firstValueFrom(
      this.http.post<{ ok: boolean; username: string }>(
        `${this.base}/api/admin/change-password`,
        { username, password },
        { headers },
      ),
    );
  }
}
