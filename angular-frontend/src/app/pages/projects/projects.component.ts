import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioApiService } from '../../services/portfolio-api.service';
import { PdfViewerService } from '../../services/pdf-viewer.service';
import type { PortfolioDocument } from '../../models/portfolio.models';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="bg-white">
      <section class="border-b border-slate-200 bg-slate-50/70">
        <div class="mx-auto max-w-6xl px-6 py-16">
          <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().projectsKicker }}</p>
          <h1 class="mt-3 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
            {{ api.siteContent().projectsHeading }}
          </h1>
          <p class="mt-4 max-w-2xl text-sm leading-relaxed text-slate-600">
            {{ api.siteContent().projectsPageIntro }}
          </p>
        </div>
      </section>

      <section class="mx-auto max-w-6xl px-6 py-16">
        <div class="space-y-12">
          @for (project of api.projects(); track project.id; let idx = $index) {
            <article class="grid items-stretch gap-8 border-b border-slate-200 pb-12 last:border-b-0 lg:grid-cols-12">
              <div class="lg:col-span-5">
                <div class="aspect-[4/3] h-full w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  @if (project.thumbnailUrl) {
                    <img [src]="project.thumbnailUrl" [alt]="project.title" class="h-full w-full object-cover" loading="lazy" />
                  } @else {
                    <div class="flex h-full items-center justify-center bg-navy-900 p-6 text-center text-white">{{ project.title }}</div>
                  }
                </div>
              </div>
              <div class="flex flex-col justify-center lg:col-span-7">
                <p class="text-xs text-slate-500">
                  <span class="font-mono tabular-nums text-slate-400">0{{ idx + 1 }}.</span>
                  <span class="mx-2 text-slate-300">·</span>
                  {{ project.industry }}
                </p>
                <h2 class="mt-2 text-2xl font-semibold tracking-tight text-navy-950">{{ project.title }}</h2>
                <p class="mt-3 text-sm leading-relaxed text-slate-600">{{ project.description }}</p>
                <p class="mt-5 border-t border-slate-100 pt-4 text-sm">
                  <span class="font-semibold text-navy-900">Contribution: </span>
                  <span class="text-slate-600">{{ project.contribution }}</span>
                </p>
                @if (project.relatedDocuments?.length) {
                  <ul class="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                    @for (doc of project.relatedDocuments; track doc.id) {
                      <li class="flex items-center justify-between gap-2 py-2.5 text-sm">
                        <span class="font-medium text-slate-800">{{ doc.title }}</span>
                        <button type="button" (click)="openDoc(doc)" class="text-xs font-semibold text-navy-900 hover:underline">View PDF</button>
                      </li>
                    }
                  </ul>
                } @else {
                  <a routerLink="/portfolio" class="mt-5 text-xs font-semibold text-navy-900 hover:underline">Explore Portfolio Library →</a>
                }
              </div>
            </article>
          }
        </div>
      </section>
    </main>
  `,
})
export class ProjectsComponent {
  readonly api = inject(PortfolioApiService);
  private readonly pdfViewer = inject(PdfViewerService);

  openDoc(doc: PortfolioDocument): void {
    this.pdfViewer.open({
      title: doc.title,
      subtitle: doc.category,
      pdfUrl: doc.pdfUrl,
      downloadUrl: doc.downloadUrl,
      filename: doc.originalFilename,
    });
  }
}
