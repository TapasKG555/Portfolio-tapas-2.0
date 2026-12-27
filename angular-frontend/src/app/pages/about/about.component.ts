import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioApiService } from '../../services/portfolio-api.service';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="bg-white">
      <section class="border-b border-slate-200 bg-slate-50/70">
        <div class="mx-auto max-w-6xl px-6 py-16 lg:py-20">
          <p class="text-xs font-semibold text-navy-700">{{ api.siteContent().aboutKicker }}</p>
          <h1 class="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
            {{ api.siteContent().aboutHeading }}
          </h1>
          <p class="mt-4 text-sm text-slate-600">
            {{ api.siteContent().fullName }} · {{ api.siteContent().experienceYears }} years of professional experience
          </p>
        </div>
      </section>

      <section class="border-b border-slate-200">
        <div class="mx-auto grid max-w-6xl gap-12 px-6 py-16 lg:grid-cols-12">
          <div class="space-y-5 font-serif text-base leading-relaxed text-slate-700 sm:text-lg lg:col-span-7">
            @for (paragraph of api.siteContent().aboutParagraphs; track paragraph) {
              <p>{{ paragraph }}</p>
            }
          </div>
          <aside class="lg:col-span-5">
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-6">
              <h2 class="text-sm font-semibold text-navy-950">Profile summary</h2>
              <dl class="mt-4 space-y-3 text-sm">
                <div class="flex justify-between gap-4 border-b border-slate-200/80 pb-2.5">
                  <dt class="text-slate-500">Experience</dt>
                  <dd class="font-mono tabular-nums text-navy-950">{{ api.siteContent().experienceYears }} years</dd>
                </div>
                <div class="flex justify-between gap-4 border-b border-slate-200/80 pb-2.5">
                  <dt class="text-slate-500">Email</dt>
                  <dd class="font-medium text-navy-950"><a [href]="'mailto:' + api.siteContent().email" class="hover:underline">{{ api.siteContent().email }}</a></dd>
                </div>
              </dl>
              <div class="mt-6 flex flex-wrap gap-3">
                @if (api.activeResume(); as resume) {
                  <a [href]="resume.downloadUrl" [attr.download]="resume.originalFilename" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">Download Resume</a>
                }
                <a routerLink="/portfolio" class="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:border-navy-900">View Portfolio</a>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section class="bg-white">
        <div class="mx-auto max-w-6xl px-6 py-16">
          <h2 class="text-2xl font-semibold tracking-tight text-navy-950">Verified skills and tools</h2>
          <div class="mt-10 grid gap-10 md:grid-cols-4">
            @for (group of api.siteContent().skillGroups; track group.group) {
              <div>
                <h3 class="border-b border-slate-200 pb-2 text-sm font-semibold text-navy-950">{{ group.group }}</h3>
                <ul class="mt-3 space-y-2 text-sm text-slate-600">
                  @for (item of group.items; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              </div>
            }
            <div>
              <h3 class="border-b border-slate-200 pb-2 text-sm font-semibold text-navy-950">Tools</h3>
              <ul class="mt-3 space-y-2 text-sm text-slate-600">
                @for (tool of api.siteContent().tools; track tool) {
                  <li>{{ tool }}</li>
                }
              </ul>
            </div>
          </div>
        </div>
      </section>
    </main>
  `,
})
export class AboutComponent {
  readonly api = inject(PortfolioApiService);
}
