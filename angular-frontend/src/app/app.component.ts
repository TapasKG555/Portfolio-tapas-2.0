import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { AuthService } from './services/auth.service';
import { PortfolioApiService } from './services/portfolio-api.service';
import { PdfViewerService } from './services/pdf-viewer.service';
import { SiteHeaderComponent } from './components/site-header.component';
import { SiteFooterComponent } from './components/site-footer.component';
import { PdfViewerModalComponent } from './components/pdf-viewer-modal.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, SiteHeaderComponent, SiteFooterComponent, PdfViewerModalComponent],
  template: `
    <div class="flex min-h-screen flex-col bg-white text-slate-900">
      @if (!isAdminRoute() && api.accessError(); as err) {
        <div class="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
          <div class="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
            <p class="text-xs font-semibold text-navy-700">
              {{ err.code === 'PRIVATE_PORTFOLIO' ? 'Private Portfolio' : 'Restricted Access' }}
            </p>
            <h1 class="mt-2 text-2xl font-semibold text-navy-950">
              @switch (err.code) {
                @case ('EMAIL_VERIFICATION_REQUIRED') { Verify Your Email }
                @case ('EMAIL_NOT_ALLOWED') { Access Denied }
                @case ('LINK_REVOKED') { Link Revoked }
                @case ('LINK_EXPIRED') { Link Expired }
                @case ('INVALID_LINK') { Invalid Share Link }
                @default { This Portfolio Is Private }
              }
            </h1>
            @if (err.shareLabel) {
              <p class="mt-1 text-xs font-medium text-slate-500">Shared view: {{ err.shareLabel }}</p>
            }
            <p class="mt-3 text-sm leading-relaxed text-slate-600">{{ err.message }}</p>

            @if (gateError()) {
              <div class="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ gateError() }}
              </div>
            }

            @if (err.code === 'EMAIL_VERIFICATION_REQUIRED' || err.code === 'EMAIL_NOT_ALLOWED') {
              <div class="mt-6 space-y-3">
                @if (auth.currentUser()?.email; as email) {
                  <p class="rounded-md bg-slate-50 px-3 py-2 text-center text-xs text-slate-600">
                    Signed in as <span class="font-semibold text-navy-950">{{ email }}</span>
                  </p>
                }
                <button
                  type="button"
                  (click)="verifyVisitorEmail()"
                  class="w-full rounded-md bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
                >
                  {{ err.code === 'EMAIL_NOT_ALLOWED' ? 'Switch Google Account' : 'Continue with Google to Verify Email' }}
                </button>
              </div>
            }

            @if (!api.isSharedView()) {
              <div class="mt-6 border-t border-slate-100 pt-4 text-center">
                <a routerLink="/admin" class="text-xs font-medium text-slate-600 hover:text-navy-900">
                  Portfolio owner? Sign in to Admin Console →
                </a>
              </div>
            }
          </div>
        </div>
      } @else {
        @if (!isAdminRoute()) {
          <app-site-header
            [brandName]="api.siteContent().fullName"
            [activeResume]="api.activeResume()"
            [hideAdminToggle]="api.isSharedView()"
          />
        }

        <div class="flex-1">
          <router-outlet />
        </div>

        @if (!isAdminRoute()) {
          <app-site-footer [content]="api.siteContent()" />
        }

        <app-pdf-viewer-modal
          [options]="pdfViewer.activeViewer()"
          (closed)="pdfViewer.close()"
        />
      }
    </div>
  `,
})
export class AppComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  readonly auth = inject(AuthService);
  readonly api = inject(PortfolioApiService);
  readonly pdfViewer = inject(PdfViewerService);
  readonly gateError = signal<string | null>(null);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: '/' },
  );

  readonly isAdminRoute = computed(() => this.currentUrl().startsWith('/admin'));

  constructor() {
    effect(() => {
      const c = this.api.siteContent();
      if (c.seoTitle) {
        this.titleService.setTitle(c.seoTitle);
      }
      if (c.seoDescription) {
        this.metaService.updateTag({ name: 'description', content: c.seoDescription });
      }
    });
  }

  ngOnInit(): void {
    void this.api.refreshPublicSite();
  }

  async verifyVisitorEmail(): Promise<void> {
    this.gateError.set(null);
    try {
      await this.auth.signInWithGoogle();
      await this.api.refreshPublicSite();
    } catch {
      this.gateError.set('Unable to verify your Google account right now. Please try again.');
    }
  }
}
