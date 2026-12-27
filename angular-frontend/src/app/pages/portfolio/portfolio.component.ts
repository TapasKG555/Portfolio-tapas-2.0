import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioApiService } from '../../services/portfolio-api.service';
import { PdfViewerService } from '../../services/pdf-viewer.service';
import {
  PORTFOLIO_CATEGORIES,
  formatBytes,
  formatDateShort,
  getDocumentDownloadLabel,
  isSpreadsheetFilename,
  type PortfolioDocument,
} from '../../models/portfolio.models';

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main class="bg-white">
      <section class="border-b border-slate-200 bg-slate-50/70">
        <div class="mx-auto max-w-6xl px-6 py-16">
          <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().portfolioKicker }}</p>
          <h1 class="mt-3 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
            {{ api.siteContent().portfolioHeading }}
          </h1>
          <p class="mt-4 max-w-2xl text-sm text-slate-600">
            {{ api.siteContent().portfolioPageIntro }}
          </p>
        </div>
      </section>

      <section class="mx-auto max-w-6xl px-6 py-12">
        <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <input
            type="search"
            [ngModel]="search()"
            (ngModelChange)="onSearchChange($event)"
            placeholder="Search titles, descriptions, or projects..."
            class="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm md:max-w-md focus:border-navy-900 focus:outline-none"
          />
          <select
            [ngModel]="sort()"
            (ngModelChange)="onSortChange($event)"
            class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="newest">Latest upload</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title (A–Z)</option>
          </select>
        </div>

        <div class="mt-6 flex flex-wrap gap-1.5 border-b border-slate-200 pb-4">
          @for (cat of categories(); track cat) {
            <button
              type="button"
              (click)="selectCategory(cat)"
              class="shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
              [class]="category() === cat ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'"
            >
              {{ cat }}
            </button>
          }
        </div>

        <div class="mt-8">
          @if (loading()) {
            <p class="py-20 text-center text-sm text-slate-500">Loading portfolio samples...</p>
          } @else if (error()) {
            <div class="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">{{ error() }}</div>
          } @else if (paginated().length === 0) {
            <div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
              <p class="text-base font-semibold text-navy-950">No published documents found</p>
              <p class="mt-1.5 text-sm text-slate-600">Once documents are uploaded and published in /admin, they appear here automatically.</p>
            </div>
          } @else {
            <div class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              @for (doc of paginated(); track doc.id) {
                <article class="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div class="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    @if (doc.thumbnailUrl) {
                      <img [src]="doc.thumbnailUrl" [alt]="doc.title" class="h-full w-full object-cover" loading="lazy" />
                    } @else {
                      <div class="flex h-full flex-col items-center justify-center bg-gradient-to-br from-navy-900 to-navy-800 p-6 text-center text-white">
                        <p class="text-sm font-medium">{{ doc.category }}</p>
                        <p class="mt-1 text-xs text-slate-300">{{ fmtBytes(doc.fileSizeBytes) }}</p>
                      </div>
                    }
                  </div>
                  <div class="flex flex-1 flex-col p-6">
                    <p class="text-xs text-slate-500">{{ doc.category }} · <span class="tabular-nums">{{ fmtDate(doc.publishedAt || doc.createdAt) }}</span></p>
                    <h2 class="mt-2 text-lg font-semibold leading-snug text-navy-950">{{ doc.title }}</h2>
                    <p class="mt-2 line-clamp-3 flex-1 text-sm text-slate-600">{{ doc.description }}</p>
                    <div class="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                      @if (isSpreadsheet(doc.originalFilename)) {
                        <a [href]="doc.downloadUrl" [attr.download]="doc.originalFilename" class="rounded-md bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">{{ getDownloadLabel(doc.originalFilename) }}</a>
                      } @else {
                        <button type="button" (click)="openDoc(doc)" class="rounded-md bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">View Sample</button>
                        <a [href]="doc.downloadUrl" [attr.download]="doc.originalFilename" class="text-xs font-semibold text-slate-700 hover:text-navy-900">{{ getDownloadLabel(doc.originalFilename) }}</a>
                      }
                    </div>
                  </div>
                </article>
              }
            </div>

            @if (totalPages() > 1) {
              <div class="mt-10 flex items-center justify-between border-t border-slate-200 pt-6">
                <span class="font-mono text-xs tabular-nums text-slate-500">Page {{ page() }} of {{ totalPages() }}</span>
                <div class="flex gap-2">
                  <button type="button" (click)="page.set(page() - 1)" [disabled]="page() <= 1" class="rounded border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-40">Previous</button>
                  <button type="button" (click)="page.set(page() + 1)" [disabled]="page() >= totalPages()" class="rounded border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-40">Next</button>
                </div>
              </div>
            }
          }
        </div>
      </section>
    </main>
  `,
})
export class PortfolioComponent implements OnInit {
  readonly api = inject(PortfolioApiService);
  private readonly pdfViewer = inject(PdfViewerService);
  readonly isSpreadsheet = isSpreadsheetFilename;
  readonly getDownloadLabel = getDocumentDownloadLabel;

  readonly categories = computed(() => [
    'All',
    ...(this.api.siteContent().categories.length
      ? this.api.siteContent().categories
      : PORTFOLIO_CATEGORIES),
  ]);
  readonly documents = signal<PortfolioDocument[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly category = signal('All');
  readonly search = signal('');
  readonly sort = signal<'newest' | 'oldest' | 'title'>('newest');
  readonly page = signal(1);
  private readonly pageSize = 9;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly fmtBytes = formatBytes;
  readonly fmtDate = formatDateShort;

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.documents().length / this.pageSize)));
  readonly paginated = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.documents().slice(start, start + this.pageSize);
  });

  ngOnInit(): void {
    void this.load();
  }

  selectCategory(cat: string): void {
    this.category.set(cat);
    this.page.set(1);
    void this.load();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page.set(1);
      void this.load();
    }, 220);
  }

  onSortChange(value: 'newest' | 'oldest' | 'title'): void {
    this.sort.set(value);
    this.page.set(1);
    void this.load();
  }

  openDoc(doc: PortfolioDocument): void {
    this.pdfViewer.open({
      title: doc.title,
      subtitle: doc.category,
      pdfUrl: doc.pdfUrl,
      downloadUrl: doc.downloadUrl,
      filename: doc.originalFilename,
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.api.getPublishedDocuments({
        category: this.category(),
        search: this.search(),
        sort: this.sort(),
      });
      this.documents.set(res.documents);
    } catch {
      this.error.set('Unable to load portfolio library.');
    } finally {
      this.loading.set(false);
    }
  }
}
