import { Component, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import type { ResumeDocument } from '../models/portfolio.models';

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header class="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        <a
          routerLink="/"
          queryParamsHandling="merge"
          (click)="mobileOpen.set(false)"
          class="shrink-0 whitespace-nowrap text-base font-semibold tracking-tight text-navy-900 hover:text-navy-700"
        >
          {{ brandName() }}
        </a>

        <nav aria-label="Primary navigation" class="hidden items-center gap-7 md:flex">
          <a routerLink="/about" queryParamsHandling="merge" routerLinkActive="border-navy-900 text-navy-900" class="shrink-0 whitespace-nowrap border-b-2 border-transparent py-1 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-navy-900">About</a>
          <a routerLink="/projects" queryParamsHandling="merge" routerLinkActive="border-navy-900 text-navy-900" class="shrink-0 whitespace-nowrap border-b-2 border-transparent py-1 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-navy-900">Projects</a>
          <a routerLink="/portfolio" queryParamsHandling="merge" routerLinkActive="border-navy-900 text-navy-900" class="shrink-0 whitespace-nowrap border-b-2 border-transparent py-1 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-navy-900">Portfolio</a>
          <a routerLink="/contact" queryParamsHandling="merge" routerLinkActive="border-navy-900 text-navy-900" class="shrink-0 whitespace-nowrap border-b-2 border-transparent py-1 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-navy-900">Contact</a>
        </nav>

        <div class="flex shrink-0 items-center gap-3">
          @if (!hideAdminToggle()) {
            <div role="group" aria-label="Switch between Portfolio and Admin" class="hidden shrink-0 items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 sm:inline-flex">
              <a routerLink="/" aria-current="page" class="whitespace-nowrap rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white shadow-xs">Portfolio</a>
              <a routerLink="/admin" class="whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-navy-950">Admin</a>
            </div>
          }
          @if (activeResume(); as resume) {
            <a
              [href]="resume.downloadUrl"
              [attr.download]="resume.originalFilename"
              class="hidden shrink-0 whitespace-nowrap rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800 md:inline-flex"
            >
              Download Resume
            </a>
          } @else {
            <a
              routerLink="/contact"
              class="hidden shrink-0 whitespace-nowrap rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800 md:inline-flex"
            >
              Get in Touch
            </a>
          }

          <button
            type="button"
            (click)="mobileOpen.set(!mobileOpen())"
            [attr.aria-label]="mobileOpen() ? 'Close menu' : 'Open menu'"
            class="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 md:hidden"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
              @if (mobileOpen()) {
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              } @else {
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              }
            </svg>
          </button>
        </div>
      </div>

      @if (mobileOpen()) {
        <nav aria-label="Mobile navigation" class="flex flex-col gap-1 border-t border-slate-200 bg-white px-6 py-4 md:hidden">
          <a routerLink="/" queryParamsHandling="merge" (click)="mobileOpen.set(false)" class="rounded-md px-3 py-2.5 text-sm font-medium text-slate-700">Home</a>
          <a routerLink="/about" queryParamsHandling="merge" (click)="mobileOpen.set(false)" class="rounded-md px-3 py-2.5 text-sm font-medium text-slate-700">About</a>
          <a routerLink="/projects" queryParamsHandling="merge" (click)="mobileOpen.set(false)" class="rounded-md px-3 py-2.5 text-sm font-medium text-slate-700">Projects</a>
          <a routerLink="/portfolio" queryParamsHandling="merge" (click)="mobileOpen.set(false)" class="rounded-md px-3 py-2.5 text-sm font-medium text-slate-700">Portfolio</a>
          <a routerLink="/contact" queryParamsHandling="merge" (click)="mobileOpen.set(false)" class="rounded-md px-3 py-2.5 text-sm font-medium text-slate-700">Contact</a>
          @if (activeResume(); as resume) {
            <a [href]="resume.downloadUrl" [attr.download]="resume.originalFilename" class="mt-2 inline-flex justify-center rounded-md bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white">Download Resume</a>
          }
          @if (!hideAdminToggle()) {
            <div class="mt-3 border-t border-slate-100 pt-3">
              <p class="mb-2 text-xs font-medium text-slate-500">Switch View</p>
              <div role="group" aria-label="Switch between Portfolio and Admin" class="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5">
                <a routerLink="/" (click)="mobileOpen.set(false)" class="whitespace-nowrap rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white shadow-xs">Portfolio</a>
                <a routerLink="/admin" (click)="mobileOpen.set(false)" class="whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-navy-950">Admin</a>
              </div>
            </div>
          }
        </nav>
      }
    </header>
  `,
})
export class SiteHeaderComponent {
  readonly brandName = input.required<string>();
  readonly activeResume = input<ResumeDocument | null>(null);
  readonly hideAdminToggle = input<boolean>(false);
  readonly mobileOpen = signal(false);
}
