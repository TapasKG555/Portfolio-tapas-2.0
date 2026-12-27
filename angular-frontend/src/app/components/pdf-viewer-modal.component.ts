import {
  Component,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as pdfjsLib from 'pdfjs-dist';
import { AuthService } from '../services/auth.service';
import type { PdfViewerOptions } from '../services/pdf-viewer.service';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

@Component({
  selector: 'app-pdf-viewer-modal',
  standalone: true,
  template: `
    @if (options(); as opts) {
      <div
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'PDF viewer for ' + opts.title"
        class="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-xs"
      >
        <div class="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-navy-950 px-4 py-3 text-white sm:px-6">
          <div class="min-w-0 flex-1">
            <h2 class="truncate text-sm font-semibold sm:text-base">{{ opts.title }}</h2>
            @if (opts.subtitle) {
              <p class="truncate text-xs text-slate-300">{{ opts.subtitle }}</p>
            }
          </div>

          <div class="flex items-center gap-2 sm:gap-4">
            @if (numPages() > 0) {
              <div class="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-1.5 py-1">
                <button type="button" (click)="prevPage()" [disabled]="pageNum() <= 1" class="rounded px-2 py-0.5 text-xs hover:bg-white/10 disabled:opacity-35">Prev</button>
                <span class="min-w-[60px] text-center font-mono text-xs tabular-nums">{{ pageNum() }} / {{ numPages() }}</span>
                <button type="button" (click)="nextPage()" [disabled]="pageNum() >= numPages()" class="rounded px-2 py-0.5 text-xs hover:bg-white/10 disabled:opacity-35">Next</button>
              </div>
            }

            <div class="hidden items-center gap-1 rounded-md border border-white/15 bg-white/5 px-1.5 py-1 sm:flex">
              <button type="button" (click)="zoomOut()" class="rounded px-2 py-0.5 text-xs hover:bg-white/10">−</button>
              <button type="button" (click)="resetZoom()" class="min-w-[44px] text-center font-mono text-xs tabular-nums">{{ percentLabel() }}%</button>
              <button type="button" (click)="zoomIn()" class="rounded px-2 py-0.5 text-xs hover:bg-white/10">+</button>
            </div>

            <button
              type="button"
              (click)="downloadPdf(opts)"
              [disabled]="loading() || !!error()"
              class="shrink-0 whitespace-nowrap rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-100 disabled:opacity-50"
            >
              Download PDF
            </button>
            <button
              type="button"
              (click)="closed.emit()"
              aria-label="Close PDF viewer"
              class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-200 hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        </div>

        <div class="flex-1 overflow-auto p-4 sm:p-8">
          <div class="mx-auto flex min-h-full max-w-5xl flex-col items-center">
            @if (loading()) {
              <p class="py-24 text-sm text-slate-200">Loading document preview...</p>
            } @else if (error()) {
              <div class="my-20 max-w-md rounded-lg border border-white/15 bg-navy-900 p-8 text-center text-white">
                <p class="text-sm font-medium">{{ error() }}</p>
                <button type="button" (click)="closed.emit()" class="mt-5 rounded-md bg-white px-4 py-2 text-xs font-semibold text-navy-900">
                  Return to Portfolio
                </button>
              </div>
            } @else {
              <div class="bg-white shadow-2xl">
                <canvas #pdfCanvas class="block max-w-full"></canvas>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class PdfViewerModalComponent {
  private readonly auth = inject(AuthService);
  readonly options = input<PdfViewerOptions | null>(null);
  readonly closed = output<void>();
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('pdfCanvas');

  private pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  private loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  private renderTask: pdfjsLib.RenderTask | null = null;

  readonly pageNum = signal(1);
  readonly numPages = signal(0);
  readonly scale = signal(1.2);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  percentLabel = () => Math.round(this.scale() * 100);

  constructor() {
    effect(() => {
      const opts = this.options();
      if (!opts) {
        this.cleanup();
        return;
      }
      void this.loadDocument(opts);
    });

    effect(() => {
      const p = this.pageNum();
      const s = this.scale();
      const canvas = this.canvasRef()?.nativeElement;
      if (this.pdfDoc && canvas) {
        void this.renderPage(canvas, p, s);
      }
    });
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(e: KeyboardEvent): void {
    if (!this.options()) return;
    if (e.key === 'Escape') this.closed.emit();
    if (e.key === 'ArrowRight') this.nextPage();
    if (e.key === 'ArrowLeft') this.prevPage();
  }

  prevPage(): void {
    this.pageNum.update((p) => Math.max(1, p - 1));
  }

  nextPage(): void {
    this.pageNum.update((p) => Math.min(this.numPages() || p, p + 1));
  }

  zoomOut(): void {
    this.scale.update((s) => Math.max(0.6, Number((s - 0.2).toFixed(1))));
  }

  zoomIn(): void {
    this.scale.update((s) => Math.min(2.4, Number((s + 0.2).toFixed(1))));
  }

  resetZoom(): void {
    this.scale.set(1.2);
  }

  private async loadDocument(opts: PdfViewerOptions): Promise<void> {
    this.cleanup();
    this.loading.set(true);
    this.error.set(null);
    this.pageNum.set(1);
    this.numPages.set(0);

    try {
      const response = opts.requiresAuth
        ? await this.auth.authFetch(opts.pdfUrl)
        : await fetch(opts.pdfUrl);
      if (!response.ok) throw new Error('Unable to load PDF preview.');
      const buffer = await response.arrayBuffer();
      const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
      this.loadingTask = task;
      const doc = await task.promise;
      this.pdfDoc = doc;
      this.numPages.set(doc.numPages);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Unable to open PDF.');
    } finally {
      this.loading.set(false);
    }
  }

  private async renderPage(canvas: HTMLCanvasElement, pageNum: number, scale: number): Promise<void> {
    if (!this.pdfDoc) return;
    if (this.renderTask) {
      this.renderTask.cancel();
    }
    const page = await this.pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const task = page.render({ canvasContext: ctx, viewport });
    this.renderTask = task;
    try {
      await task.promise;
    } catch {
      // Ignore cancelled render tasks
    }
  }

  async downloadPdf(opts: PdfViewerOptions): Promise<void> {
    const url = opts.downloadUrl || `${opts.pdfUrl}${opts.pdfUrl.includes('?') ? '&' : '?'}download=1`;
    if (!opts.requiresAuth) {
      const a = document.createElement('a');
      a.href = url;
      a.download = opts.filename || `${opts.title}.pdf`;
      a.click();
      return;
    }
    const res = await this.auth.authFetch(url);
    if (!res.ok) return;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = opts.filename || `${opts.title}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  }

  private cleanup(): void {
    if (this.renderTask) {
      this.renderTask.cancel();
      this.renderTask = null;
    }
    if (this.loadingTask) {
      void this.loadingTask.destroy();
      this.loadingTask = null;
    }
    this.pdfDoc = null;
  }
}
