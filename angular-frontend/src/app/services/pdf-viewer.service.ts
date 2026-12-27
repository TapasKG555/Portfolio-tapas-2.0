import { Injectable, signal } from '@angular/core';

export interface PdfViewerOptions {
  title: string;
  subtitle?: string;
  pdfUrl: string;
  downloadUrl?: string;
  filename?: string;
  requiresAuth?: boolean;
}

@Injectable({ providedIn: 'root' })
export class PdfViewerService {
  readonly activeViewer = signal<PdfViewerOptions | null>(null);

  open(options: PdfViewerOptions): void {
    this.activeViewer.set(options);
  }

  close(): void {
    this.activeViewer.set(null);
  }
}
