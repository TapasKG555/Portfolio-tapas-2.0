import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioApiService } from '../services/portfolio-api.service';
import type { SiteContent } from '../models/portfolio.models';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [RouterLink],
  template: `
    <footer class="border-t border-slate-200 bg-slate-50">
      <div class="mx-auto max-w-6xl px-6 py-12">
        <div class="grid gap-10 md:grid-cols-12">
          <div class="md:col-span-5">
            <p class="text-base font-semibold tracking-tight text-navy-900">{{ content().fullName }}</p>
            <p class="mt-2 max-w-sm text-sm leading-relaxed text-slate-600">{{ content().headline }}</p>
            <p class="mt-3 text-xs text-slate-500">{{ content().location }}</p>
          </div>
          <div class="md:col-span-3">
            <p class="text-xs font-semibold text-navy-900">Navigation</p>
            <ul class="mt-3 space-y-2 text-sm text-slate-600">
              <li><a routerLink="/" queryParamsHandling="merge" class="hover:text-navy-900">Home</a></li>
              <li><a routerLink="/about" queryParamsHandling="merge" class="hover:text-navy-900">About</a></li>
              <li><a routerLink="/projects" queryParamsHandling="merge" class="hover:text-navy-900">Projects</a></li>
              <li><a routerLink="/portfolio" queryParamsHandling="merge" class="hover:text-navy-900">Portfolio Library</a></li>
            </ul>
          </div>
          <div class="md:col-span-4">
            <p class="text-xs font-semibold text-navy-900">Connect</p>
            <ul class="mt-3 space-y-2 text-sm text-slate-600">
              <li><a [href]="'mailto:' + content().email" class="hover:text-navy-900">{{ content().email }}</a></li>
              @if (content().linkedinUrl) {
                <li><a [href]="content().linkedinUrl" target="_blank" rel="noopener noreferrer" class="hover:text-navy-900">LinkedIn Profile</a></li>
              }
              <li><a routerLink="/contact" queryParamsHandling="merge" class="hover:text-navy-900">Send an Inquiry</a></li>
            </ul>
          </div>
        </div>
        <div class="mt-10 flex flex-col items-start justify-between gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {{ year }} {{ content().fullName }}. {{ content().footerCopyrightNote }}</p>
          @if (!api.isSharedView()) {
            <a routerLink="/admin" class="text-slate-500 hover:text-navy-900">Admin Sign-In</a>
          }
        </div>
      </div>
    </footer>
  `,
})
export class SiteFooterComponent {
  readonly api = inject(PortfolioApiService);
  readonly content = input.required<SiteContent>();
  readonly year = new Date().getFullYear();
}
