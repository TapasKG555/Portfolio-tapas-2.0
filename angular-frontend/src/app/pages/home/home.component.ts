import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioApiService } from '../../services/portfolio-api.service';
import { PdfViewerService } from '../../services/pdf-viewer.service';
import {
  DEFAULT_HERO_IMAGE_URL,
  formatDateShort,
  type PortfolioDocument,
} from '../../models/portfolio.models';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main>
      <section class="border-b border-slate-200 bg-white">
        <div class="mx-auto max-w-6xl px-6 py-16 lg:py-20">
          <div class="grid items-stretch gap-12 lg:grid-cols-12">
            <div class="flex flex-col justify-center lg:col-span-7">
              <p class="text-sm font-medium text-navy-700">{{ api.siteContent().headline }}</p>
              <h1 class="mt-4 text-4xl font-semibold leading-[1.12] tracking-tight text-navy-950 sm:text-5xl lg:text-[3.35rem]">
                {{ api.siteContent().fullName }}
              </h1>
              <p class="mt-6 max-w-xl font-serif text-lg leading-relaxed text-slate-600 sm:text-xl">
                {{ api.siteContent().intro }}
              </p>
              <div class="mt-9 flex flex-wrap items-center gap-4">
                <a routerLink="/portfolio" class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-navy-900 px-6 py-3 text-sm font-semibold text-white hover:bg-navy-800">
                  {{ api.siteContent().heroPrimaryCtaLabel || 'View Portfolio' }}
                </a>
                @if (api.activeResume(); as resume) {
                  <a [href]="resume.downloadUrl" [attr.download]="resume.originalFilename" class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-navy-900 hover:border-navy-900 hover:bg-slate-50">
                    {{ api.siteContent().heroSecondaryCtaLabel || 'Download Resume' }}
                  </a>
                } @else {
                  <a routerLink="/contact" class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-navy-900 hover:border-navy-900 hover:bg-slate-50">
                    Contact Me
                  </a>
                }
              </div>
              <p class="mt-5 text-xs text-slate-500">{{ api.siteContent().location }}</p>
            </div>
            <div class="lg:col-span-5">
              <div class="aspect-[4/3] h-full w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                <img [src]="api.siteContent().heroImageUrl || defaultHeroImage" [alt]="api.siteContent().fullName + ' workspace'" class="h-full w-full object-cover" />
              </div>
            </div>
          </div>

          @if (api.siteContent().sectionVisibility.showStatsRow) {
            <div class="mt-14 grid grid-cols-2 gap-8 border-t border-slate-200 pt-8 md:grid-cols-4">
              <div>
                <p class="font-mono text-2xl font-medium tabular-nums text-navy-950">{{ api.siteContent().experienceYears }}</p>
                <p class="mt-1 text-xs text-slate-600">{{ api.siteContent().statsLabels.experienceLabel }}</p>
              </div>
              <div>
                <p class="font-mono text-2xl font-medium tabular-nums text-navy-950">{{ api.projects().length }}</p>
                <p class="mt-1 text-xs text-slate-600">{{ api.siteContent().statsLabels.projectsLabel }}</p>
              </div>
              <div>
                <p class="font-mono text-2xl font-medium tabular-nums text-navy-950">{{ api.siteContent().categories.length }}</p>
                <p class="mt-1 text-xs text-slate-600">{{ api.siteContent().statsLabels.categoriesLabel }}</p>
              </div>
              <div>
                <p class="font-mono text-2xl font-medium tabular-nums text-navy-950">{{ api.totalPublishedDocuments() }}</p>
                <p class="mt-1 text-xs text-slate-600">{{ api.siteContent().statsLabels.documentsLabel }}</p>
              </div>
            </div>
          }
        </div>
      </section>

      @if (api.siteContent().sectionVisibility.showAboutSection) {
        <section class="border-b border-slate-200 bg-slate-50/70">
          <div class="mx-auto max-w-6xl px-6 py-20">
            <div class="grid gap-12 lg:grid-cols-12">
              <div class="lg:col-span-5">
                <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().aboutKicker }}</p>
                <h2 class="mt-2 text-3xl font-semibold tracking-tight text-navy-950">{{ api.siteContent().aboutHeading }}</h2>
                <p class="mt-4 text-sm leading-relaxed text-slate-600">{{ api.siteContent().aboutParagraphs[0] }}</p>
                <a routerLink="/about" class="mt-6 inline-block text-sm font-semibold text-navy-900 underline-offset-4 hover:underline">
                  {{ api.siteContent().aboutCtaLabel || 'Read full profile' }} →
                </a>
              </div>
              <div class="grid gap-8 sm:grid-cols-2 lg:col-span-7">
                @for (item of api.siteContent().experienceHighlights; track $index) {
                  <div class="border-t border-slate-200 pt-5">
                    <p class="font-mono text-xs tabular-nums text-slate-400">0{{ $index + 1 }}.</p>
                    <h3 class="mt-2 text-base font-semibold text-navy-950">{{ item.title }}</h3>
                    <p class="mt-2 text-sm leading-relaxed text-slate-600">{{ item.summary }}</p>
                  </div>
                }
              </div>
            </div>
          </div>
        </section>
      }

      @if (api.siteContent().sectionVisibility.showSkillsSection) {
        <section class="border-b border-slate-200 bg-white">
          <div class="mx-auto max-w-6xl px-6 py-20">
            <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().skillsKicker }}</p>
            <h2 class="mt-2 text-3xl font-semibold tracking-tight text-navy-950">{{ api.siteContent().skillsHeading }}</h2>
            @if (api.siteContent().skillsSubtitle) {
              <p class="mt-3 max-w-2xl text-sm text-slate-600">{{ api.siteContent().skillsSubtitle }}</p>
            }
            <div class="mt-12 grid gap-10 md:grid-cols-3">
              @for (group of api.siteContent().skillGroups; track $index) {
                <div class="border-t border-navy-900/15 pt-5">
                  <h3 class="text-base font-semibold text-navy-950">{{ group.group }}</h3>
                  <ul class="mt-4 space-y-2 text-sm text-slate-600">
                    @for (skill of group.items; track $index) {
                      <li>{{ skill }}</li>
                    }
                  </ul>
                </div>
              }
            </div>
            <div class="mt-12 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-6 text-sm">
              <span class="font-semibold text-navy-900">Tools</span>
              <span class="text-slate-300">/</span>
              @for (tool of api.siteContent().tools; track $index; let last = $last) {
                <span class="text-slate-600">{{ tool }}@if (!last) { <span class="ml-4 text-slate-300">·</span> }</span>
              }
            </div>
          </div>
        </section>
      }

      @if (api.siteContent().sectionVisibility.showProjectsSection) {
        <section class="border-b border-slate-200 bg-slate-50/70">
          <div class="mx-auto max-w-6xl px-6 py-20">
            <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().projectsKicker }}</p>
                <h2 class="mt-2 text-3xl font-semibold tracking-tight text-navy-950">{{ api.siteContent().projectsHeading }}</h2>
              </div>
              <a routerLink="/projects" class="text-sm font-semibold text-navy-900 underline-offset-4 hover:underline">View all projects →</a>
            </div>
            <div class="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              @for (project of api.projects().slice(0, 6); track project.id) {
                <article class="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div class="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    @if (project.thumbnailUrl) {
                      <img [src]="project.thumbnailUrl" [alt]="project.title" class="h-full w-full object-cover" loading="lazy" />
                    } @else {
                      <div class="flex h-full items-center justify-center bg-navy-900 p-6 text-center text-sm text-white">{{ project.title }}</div>
                    }
                  </div>
                  <div class="flex flex-1 flex-col p-6">
                    <p class="text-xs font-medium text-slate-500">{{ project.industry }}</p>
                    <h3 class="mt-2 text-lg font-semibold leading-snug text-navy-950">{{ project.title }}</h3>
                    <p class="mt-2 line-clamp-3 flex-1 text-sm text-slate-600">{{ project.description }}</p>
                  </div>
                </article>
              }
            </div>
          </div>
        </section>
      }

      @if (api.siteContent().sectionVisibility.showRecentDocsSection) {
        <section class="border-b border-slate-200 bg-white">
          <div class="mx-auto max-w-6xl px-6 py-20">
            <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().portfolioKicker }}</p>
                <h2 class="mt-2 text-3xl font-semibold tracking-tight text-navy-950">{{ api.siteContent().portfolioHeading }}</h2>
              </div>
              <a routerLink="/portfolio" class="text-sm font-semibold text-navy-900 underline-offset-4 hover:underline">Browse full library →</a>
            </div>
            @if (api.recentDocuments().length === 0) {
              <div class="mt-10 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-14 text-center">
                <h3 class="text-base font-semibold text-navy-950">No published samples yet</h3>
                <p class="mx-auto mt-1.5 max-w-md text-sm text-slate-600">Approved PDF documents uploaded through /admin appear here automatically.</p>
              </div>
            } @else {
              <div class="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                @for (doc of api.recentDocuments(); track doc.id) {
                  <article class="flex flex-col rounded-lg border border-slate-200 bg-white p-6">
                    <p class="text-xs text-slate-500">{{ doc.category }} · <span class="tabular-nums">{{ fmtDate(doc.publishedAt || doc.createdAt) }}</span></p>
                    <h3 class="mt-2 text-base font-semibold text-navy-950">{{ doc.title }}</h3>
                    <p class="mt-2 line-clamp-2 flex-1 text-sm text-slate-600">{{ doc.description }}</p>
                    <div class="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4 text-xs">
                      <button type="button" (click)="openDoc(doc)" class="font-semibold text-navy-900 hover:underline">View Sample</button>
                      <span class="text-slate-300">·</span>
                      <a [href]="doc.downloadUrl" [attr.download]="doc.originalFilename" class="font-medium text-slate-600 hover:text-navy-900">Download PDF</a>
                    </div>
                  </article>
                }
              </div>
            }
          </div>
        </section>
      }

      @if (api.siteContent().sectionVisibility.showContactBanner) {
        <section class="bg-navy-950 text-white">
          <div class="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-16 md:flex-row md:items-center">
            <div class="max-w-2xl">
              <h2 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ api.siteContent().contactBannerHeading }}</h2>
              <p class="mt-2 text-sm text-slate-300">{{ api.siteContent().availabilityNote }}</p>
            </div>
            <a routerLink="/contact" class="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-white px-6 py-3 text-sm font-semibold text-navy-950 hover:bg-slate-100">
              {{ api.siteContent().contactBannerButtonLabel || 'Start a Conversation' }}
            </a>
          </div>
        </section>
      }
    </main>
  `,
})
export class HomeComponent {
  readonly api = inject(PortfolioApiService);
  private readonly pdfViewer = inject(PdfViewerService);
  readonly fmtDate = formatDateShort;
  readonly defaultHeroImage = DEFAULT_HERO_IMAGE_URL;

  openDoc(doc: PortfolioDocument): void {
    this.pdfViewer.open({
      title: doc.title,
      subtitle: doc.category,
      pdfUrl: doc.pdfUrl,
      downloadUrl: doc.downloadUrl,
      filename: doc.originalFilename,
      requiresAuth: false,
    });
  }
}
