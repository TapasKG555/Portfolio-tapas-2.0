import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { PortfolioApiService } from '../../services/portfolio-api.service';
import { PdfViewerService } from '../../services/pdf-viewer.service';
import {
  DEFAULT_HERO_IMAGE_URL,
  PORTFOLIO_CATEGORIES,
  formatBytes,
  formatDateShort,
  isSpreadsheetFilename,
  type AdminOverview,
  type ContactMessage,
  type DocumentStatus,
  type PortfolioAccessSettingsDTO,
  type PortfolioDocument,
  type PortfolioProject,
  type PortfolioVisibility,
  type ResumeDocument,
  type SectionVisibility,
  type ShareLinkAccessType,
  type SiteContent,
} from '../../models/portfolio.models';

type AdminTab =
  | 'overview'
  | 'preview'
  | 'upload'
  | 'documents'
  | 'projects'
  | 'resume'
  | 'settings'
  | 'share'
  | 'security'
  | 'messages';
type SettingsSubTab = 'hero' | 'sections' | 'about' | 'skills' | 'pages' | 'seo';

interface UploadQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  thumbnailFile: File | null;
  title: string;
  description: string;
  category: string;
  projectName: string;
  author: string;
  tags: string;
  progress: number;
  state: 'ready' | 'uploading' | 'done' | 'error' | 'cancelled';
  errorMessage?: string;
  sub?: Subscription;
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    @if (!auth.authReady()) {
      <div class="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verifying administrator session...
      </div>
    } @else if (!auth.adminVerified()) {
      <div class="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
        <div class="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
          <p class="text-xs font-semibold text-navy-700">Private Console</p>
          <h1 class="mt-2 text-2xl font-semibold text-navy-950">Admin Sign-In</h1>
          <p class="mt-2 text-sm text-slate-600">
            @if (auth.needsFirstRunSetup()) {
              First-run setup: create your administrator username and password below, or sign in with your authorized Google account.
            } @else {
              Sign in with your administrator username and password or your authorized Google account. Public registration is disabled.
            }
          </p>

          @if (auth.authError()) {
            <div class="mt-5 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {{ auth.authError() }}
            </div>
          }

          <form (ngSubmit)="submitPasswordLogin()" class="mt-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-navy-900">Username</label>
              <input
                [(ngModel)]="loginUsername"
                name="adminUsername"
                type="text"
                autocomplete="username"
                required
                placeholder="Enter admin username"
                class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm focus:border-navy-900 focus:outline-none"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-navy-900">Password</label>
              <input
                [(ngModel)]="loginPassword"
                name="adminPassword"
                type="password"
                [autocomplete]="auth.needsFirstRunSetup() ? 'new-password' : 'current-password'"
                required
                [placeholder]="auth.needsFirstRunSetup() ? 'Minimum 8 characters' : 'Enter password'"
                class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm focus:border-navy-900 focus:outline-none"
              />
            </div>
            @if (auth.needsFirstRunSetup()) {
              <div>
                <label class="block text-xs font-semibold text-navy-900">Confirm Password</label>
                <input
                  [(ngModel)]="confirmPassword"
                  name="adminConfirmPassword"
                  type="password"
                  autocomplete="new-password"
                  required
                  placeholder="Re-enter password"
                  class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm focus:border-navy-900 focus:outline-none"
                />
              </div>
            }
            <button type="submit" class="w-full rounded-md bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800">
              {{ auth.needsFirstRunSetup() ? 'Create Admin Credentials & Sign In' : 'Sign In' }}
            </button>
          </form>

          <div class="my-5 flex items-center gap-3">
            <div class="h-px flex-1 bg-slate-200"></div>
            <span class="text-xs font-medium text-slate-400">or</span>
            <div class="h-px flex-1 bg-slate-200"></div>
          </div>

          <div class="space-y-3">
            @if (!auth.currentUser()) {
              <button type="button" (click)="signIn()" class="w-full rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 hover:bg-slate-50">
                Sign in with Google
              </button>
            } @else {
              @if (auth.currentUser()?.email; as email) {
                <p class="rounded-md bg-slate-50 px-3 py-2 text-center text-xs text-slate-600">
                  Google account: <span class="font-semibold text-navy-950">{{ email }}</span>
                </p>
              }
              <button type="button" (click)="signOut()" class="w-full rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                Sign out Google account
              </button>
            }
            <a routerLink="/" class="block text-center text-xs font-medium text-slate-600 hover:text-navy-900">
              ← Return to Public Portfolio
            </a>
          </div>
        </div>
      </div>
    } @else {
      <div class="flex min-h-screen bg-slate-50">
        <!-- Sidebar -->
        <aside class="hidden w-64 shrink-0 flex-col bg-navy-950 text-slate-200 lg:flex">
          <div class="border-b border-white/10 px-6 py-5">
            <p class="text-sm font-semibold text-white">Portfolio Admin</p>
            <p class="mt-0.5 truncate text-xs text-slate-400">{{ auth.adminEmail() }}</p>
          </div>
          <nav class="flex-1 space-y-1 px-3 py-4">
            @for (item of navItems; track item.id) {
              <button
                type="button"
                (click)="selectTab(item.id)"
                class="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors"
                [class]="tab() === item.id ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'"
              >
                <span>{{ item.label }}</span>
                @if (item.id === 'messages' && overview()?.unreadMessages) {
                  <span class="font-mono text-xs tabular-nums">{{ overview()!.unreadMessages }}</span>
                }
              </button>
            }
          </nav>
          <div class="space-y-1 border-t border-white/10 px-3 py-4 text-xs">
            <a routerLink="/" class="block rounded-md px-3 py-2 text-slate-300 hover:bg-white/10 hover:text-white">← View Public Site</a>
            <button type="button" (click)="signOut()" class="w-full rounded-md px-3 py-2 text-left text-slate-300 hover:bg-white/10 hover:text-white">Sign Out</button>
          </div>
        </aside>

        <!-- Main Viewport -->
        <div class="flex min-w-0 flex-1 flex-col">
          <header class="flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6">
            <p class="text-sm text-slate-500">
              Admin <span class="mx-1.5 text-slate-300">/</span>
              <span class="font-semibold capitalize text-navy-950">{{ tab() }}</span>
            </p>
            <div class="flex items-center gap-3">
              @if (accessSettings(); as acc) {
                <button
                  type="button"
                  (click)="selectTab('share')"
                  class="hidden rounded border px-2.5 py-1 text-xs font-semibold transition-colors sm:inline-flex"
                  [class]="acc.visibility === 'private' ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'"
                >
                  {{ acc.visibility === 'private' ? 'Private Portfolio' : 'Public Portfolio' }}
                </button>
              }
              <button
                type="button"
                (click)="selectTab('preview')"
                class="hidden rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-950 hover:bg-slate-50 md:inline-flex"
              >
                Preview Site
              </button>
              <div role="group" aria-label="Switch between Portfolio and Admin" class="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-100 p-0.5">
                <a routerLink="/" (click)="api.clearShareToken()" class="whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-navy-950">Portfolio</a>
                <span class="whitespace-nowrap rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white shadow-xs">Admin</span>
              </div>
            </div>
          </header>

          <main class="mx-auto w-full max-w-6xl flex-1 p-6 sm:p-8">
            @if (feedbackError()) {
              <div role="alert" class="mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{{ feedbackError() }}</div>
            }
            @if (feedbackSuccess()) {
              <div class="mb-5 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ feedbackSuccess() }}</div>
            }

            <!-- OVERVIEW -->
            @if (tab() === 'overview' && overview(); as ov) {
              <div class="space-y-8">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <h1 class="text-xl font-semibold text-navy-950">Dashboard Overview</h1>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" (click)="selectTab('upload')" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Upload New PDF</button>
                    <button type="button" (click)="selectTab('settings')" class="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900">Edit Website Content</button>
                    <button type="button" (click)="selectTab('resume')" class="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900">Manage Resume</button>
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-4 md:grid-cols-5">
                  <div class="rounded-lg border border-slate-200 bg-white p-5"><p class="text-xs text-slate-500">Total documents</p><p class="mt-2 font-mono text-2xl tabular-nums text-navy-950">{{ ov.totalDocuments }}</p></div>
                  <div class="rounded-lg border border-slate-200 bg-white p-5"><p class="text-xs text-slate-500">Published</p><p class="mt-2 font-mono text-2xl tabular-nums text-emerald-700">{{ ov.publishedDocuments }}</p></div>
                  <div class="rounded-lg border border-slate-200 bg-white p-5"><p class="text-xs text-slate-500">Drafts</p><p class="mt-2 font-mono text-2xl tabular-nums text-slate-800">{{ ov.draftDocuments }}</p></div>
                  <div class="rounded-lg border border-slate-200 bg-white p-5"><p class="text-xs text-slate-500">Unpublished</p><p class="mt-2 font-mono text-2xl tabular-nums text-amber-700">{{ ov.unpublishedDocuments }}</p></div>
                  <div class="rounded-lg border border-slate-200 bg-white p-5"><p class="text-xs text-slate-500">Categories</p><p class="mt-2 font-mono text-2xl tabular-nums text-navy-950">{{ ov.totalCategories }}</p></div>
                </div>
                <div class="rounded-lg border border-slate-200 bg-white p-6">
                  <h2 class="text-sm font-semibold text-navy-950">Recent Uploads</h2>
                  @if (ov.recentDocuments.length === 0) {
                    <p class="mt-3 text-xs text-slate-500">No documents uploaded yet.</p>
                  } @else {
                    <ul class="mt-4 divide-y divide-slate-100">
                      @for (doc of ov.recentDocuments; track doc.id) {
                        <li class="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                          <div>
                            <p class="font-medium text-navy-950">{{ doc.title }}</p>
                            <p class="text-xs text-slate-500">{{ doc.category }} · {{ fmtDate(doc.createdAt) }}</p>
                          </div>
                          <span class="text-xs font-semibold capitalize text-slate-600">{{ doc.status }}</span>
                        </li>
                      }
                    </ul>
                  }
                </div>
              </div>
            }

            <!-- UPLOAD -->
            @if (tab() === 'upload') {
              <div class="space-y-6">
                <h1 class="text-xl font-semibold text-navy-950">Upload PDF Documents</h1>
                <div
                  (dragover)="$event.preventDefault(); dragging.set(true)"
                  (dragleave)="dragging.set(false)"
                  (drop)="onDrop($event)"
                  (click)="pdfInput.click()"
                  class="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors"
                  [class]="dragging() ? 'border-navy-900 bg-navy-50' : 'border-slate-300 bg-slate-50/70'"
                >
                  <p class="text-sm font-semibold text-navy-950">Drop PDF, Excel, or CSV files here, or click to browse</p>
                  <p class="mt-1 text-xs text-slate-500">Supports PDF, .xlsx, .xls, and .csv · Max 15 MB per file</p>
                  <input #pdfInput type="file" accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" multiple class="hidden" (change)="onFilesPicked($event)" />
                </div>

                <datalist id="ng-upload-projects">
                  @for (name of projectNames(); track name) {
                    <option [value]="name"></option>
                  }
                </datalist>

                @for (item of uploadQueue(); track item.id) {
                  <div class="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <p class="text-sm font-semibold text-navy-950">{{ item.file.name }}</p>
                        <p class="font-mono text-xs tabular-nums text-slate-500">{{ fmtBytes(item.file.size) }}</p>
                      </div>
                      <div class="flex gap-2">
                        @if (!isSpreadsheet(item.file.name)) {
                          <button type="button" (click)="previewLocal(item)" class="rounded border border-slate-300 px-3 py-1 text-xs">Preview PDF</button>
                        }
                        @if (item.state === 'uploading') {
                          <button type="button" (click)="cancelUpload(item)" class="rounded border border-red-200 px-3 py-1 text-xs text-red-700">Cancel</button>
                        } @else {
                          <button type="button" (click)="removeUploadItem(item.id)" class="rounded border border-slate-200 px-3 py-1 text-xs text-slate-600">Remove</button>
                        }
                      </div>
                    </div>

                    @if (item.state === 'done') {
                      <p class="text-sm font-medium text-emerald-700">Uploaded successfully.</p>
                    } @else {
                      <div class="grid gap-4 md:grid-cols-2">
                        <input [(ngModel)]="item.title" placeholder="Document title *" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <select [(ngModel)]="item.category" class="rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                          @for (c of categories(); track c) { <option [value]="c">{{ c }}</option> }
                        </select>
                        <textarea [(ngModel)]="item.description" rows="2" placeholder="Description" class="rounded border border-slate-300 px-3 py-2 text-sm md:col-span-2"></textarea>
                        <input [(ngModel)]="item.projectName" list="ng-upload-projects" placeholder="Project name" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="item.tags" placeholder="Tags (comma-separated)" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="item.author" placeholder="Author" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <label class="flex cursor-pointer items-center gap-2 rounded border border-slate-300 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50">
                          <span class="truncate">{{ item.thumbnailFile ? item.thumbnailFile.name : 'Cover image (optional, PNG/JPEG/WebP)' }}</span>
                          <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" (change)="onUploadThumbPicked($event, item)" />
                        </label>
                      </div>
                      @if (item.state === 'uploading') {
                        <div class="h-1.5 w-full overflow-hidden rounded bg-slate-100">
                          <div class="h-full bg-navy-900" [style.width.%]="item.progress"></div>
                        </div>
                      }
                      @if (item.errorMessage) {
                        <p class="text-xs text-red-600">{{ item.errorMessage }}</p>
                      }
                      <div class="flex gap-3">
                        <button type="button" (click)="startUpload(item, 'draft')" class="rounded border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900">Save as Draft</button>
                        <button type="button" (click)="startUpload(item, 'published')" class="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Publish Immediately</button>
                      </div>
                    }
                  </div>
                }
              </div>
            }

            <!-- DOCUMENTS -->
            @if (tab() === 'documents') {
              <div class="space-y-5">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <h1 class="text-xl font-semibold text-navy-950">Manage Portfolio Documents</h1>
                  <button type="button" (click)="selectTab('upload')" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Upload New PDF</button>
                </div>

                <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    type="search"
                    [ngModel]="docSearch()"
                    (ngModelChange)="docSearch.set($event); reloadDocuments()"
                    placeholder="Search documents..."
                    class="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy-900 focus:outline-none"
                  />
                  <select
                    [ngModel]="docCategoryFilter()"
                    (ngModelChange)="docCategoryFilter.set($event); reloadDocuments()"
                    class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="All">All categories</option>
                    @for (c of categories(); track c) { <option [value]="c">{{ c }}</option> }
                  </select>
                  <select
                    [ngModel]="docStatusFilter()"
                    (ngModelChange)="docStatusFilter.set($event); reloadDocuments()"
                    class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="all">All statuses</option>
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="unpublished">Unpublished</option>
                  </select>
                </div>

                <input #replacePdfInput type="file" accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" class="hidden" (change)="onReplacePdfPicked($event)" />

                <div class="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table class="w-full min-w-[760px] text-left text-sm">
                    <thead class="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr><th class="px-4 py-3">Title</th><th class="px-4 py-3">Category</th><th class="px-4 py-3">Updated</th><th class="px-4 py-3">Status</th><th class="px-4 py-3 text-right">Actions</th></tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      @for (doc of docs(); track doc.id) {
                        <tr>
                          <td class="px-4 py-3">
                            <p class="font-medium text-navy-950">{{ doc.title }}</p>
                            <p class="font-mono text-xs tabular-nums text-slate-500">{{ doc.originalFilename }} · {{ fmtBytes(doc.fileSizeBytes) }}</p>
                          </td>
                          <td class="px-4 py-3 text-xs text-slate-600">{{ doc.category }}</td>
                          <td class="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">{{ fmtDate(doc.updatedAt) }}</td>
                          <td class="px-4 py-3 text-xs font-semibold capitalize">{{ doc.status }}</td>
                          <td class="px-4 py-3 text-right text-xs">
                            <div class="flex items-center justify-end gap-2">
                              <button type="button" (click)="previewAdminDoc(doc)" class="text-navy-900 hover:underline">Preview</button>
                              <button type="button" (click)="openEditDoc(doc)" class="text-slate-700 hover:underline">Edit</button>
                              <button type="button" (click)="triggerReplacePdf(doc.id, replacePdfInput)" class="text-slate-700 hover:underline">Replace PDF</button>
                              @if (doc.status === 'published') {
                                <button type="button" (click)="toggleDocStatus(doc, 'unpublished')" class="text-amber-700 hover:underline">Unpublish</button>
                              } @else {
                                <button type="button" (click)="toggleDocStatus(doc, 'published')" class="font-semibold text-navy-900 hover:underline">Publish</button>
                              }
                              @if (confirmDeleteDocId() === doc.id) {
                                <button type="button" (click)="deleteDoc(doc.id)" class="rounded bg-red-600 px-2 py-0.5 font-semibold text-white">Confirm</button>
                                <button type="button" (click)="confirmDeleteDocId.set(null)" class="text-slate-500">Cancel</button>
                              } @else {
                                <button type="button" (click)="confirmDeleteDocId.set(doc.id)" class="text-red-600 hover:underline">Delete</button>
                              }
                            </div>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                @if (editingDoc(); as ed) {
                  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
                    <div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
                      <h2 class="border-b border-slate-200 pb-3 text-base font-semibold text-navy-950">Edit Document Metadata</h2>
                      <div class="mt-4 space-y-4">
                        <input [(ngModel)]="editDocTitle" placeholder="Title *" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                        <select [(ngModel)]="editDocCategory" class="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                          @for (c of editDocCategoryOptions(); track c) { <option [value]="c">{{ c }}</option> }
                        </select>
                        <textarea [(ngModel)]="editDocDescription" rows="3" placeholder="Description" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"></textarea>
                        <div class="grid gap-4 sm:grid-cols-2">
                          <input [(ngModel)]="editDocProject" list="ng-edit-projects" placeholder="Project name" class="rounded-md border border-slate-300 px-3 py-2 text-sm" />
                          <input [(ngModel)]="editDocAuthor" placeholder="Author" class="rounded-md border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                        <datalist id="ng-edit-projects">
                          @for (name of projectNames(); track name) { <option [value]="name"></option> }
                        </datalist>
                        <input [(ngModel)]="editDocTags" placeholder="Tags (comma-separated)" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                        <div>
                          <label class="block text-xs font-semibold text-navy-900">Replace Cover Image (optional)</label>
                          <input type="file" accept="image/png,image/jpeg,image/webp" (change)="onEditDocThumbPicked($event)" class="mt-1 block w-full text-xs text-slate-600" />
                        </div>
                      </div>
                      <div class="mt-6 flex justify-end gap-3 border-t border-slate-200 pt-4">
                        <button type="button" (click)="editingDoc.set(null)" class="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                        <button type="button" (click)="saveEditDoc()" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Save Changes</button>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- PROJECTS -->
            @if (tab() === 'projects') {
              <div class="space-y-5">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <h1 class="text-xl font-semibold text-navy-950">Manage Projects</h1>
                  <button type="button" (click)="openNewProject()" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Add New Project</button>
                </div>
                <div class="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  @for (p of projects(); track p.id) {
                    <div class="flex flex-wrap items-start justify-between gap-4 p-5">
                      <div class="flex gap-4">
                        @if (p.thumbnailUrl) {
                          <img [src]="p.thumbnailUrl" [alt]="p.title" class="h-16 w-24 shrink-0 rounded border border-slate-200 object-cover" />
                        }
                        <div>
                          <p class="text-xs text-slate-500">{{ p.industry }} · Order {{ p.displayOrder }} · <span class="capitalize">{{ p.status }}</span></p>
                          <h2 class="mt-1 text-base font-semibold text-navy-950">{{ p.title }}</h2>
                          <p class="mt-1 text-sm text-slate-600">{{ p.description }}</p>
                        </div>
                      </div>
                      <div class="flex gap-3 text-xs">
                        <button type="button" (click)="openEditProject(p)" class="font-medium text-navy-900 hover:underline">Edit</button>
                        @if (confirmDeleteProjectId() === p.id) {
                          <button type="button" (click)="deleteProject(p.id)" class="rounded bg-red-600 px-2 py-0.5 font-semibold text-white">Confirm</button>
                          <button type="button" (click)="confirmDeleteProjectId.set(null)" class="text-slate-500">Cancel</button>
                        } @else {
                          <button type="button" (click)="confirmDeleteProjectId.set(p.id)" class="font-medium text-red-600 hover:underline">Delete</button>
                        }
                      </div>
                    </div>
                  }
                </div>

                @if (projectModalOpen()) {
                  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
                    <div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
                      <h2 class="border-b border-slate-200 pb-3 text-base font-semibold text-navy-950">
                        {{ editingProjectId() ? 'Edit Project' : 'Add New Project' }}
                      </h2>
                      <div class="mt-4 space-y-4">
                        <input [(ngModel)]="projTitle" placeholder="Project Title *" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                        <div class="grid gap-4 sm:grid-cols-2">
                          <input [(ngModel)]="projIndustry" placeholder="Industry / Technology *" class="rounded-md border border-slate-300 px-3 py-2 text-sm" />
                          <input [(ngModel)]="projOrder" type="number" placeholder="Display Order" class="rounded-md border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                        <textarea [(ngModel)]="projDescription" rows="3" placeholder="Project Description" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"></textarea>
                        <textarea [(ngModel)]="projContribution" rows="2" placeholder="Your Contribution" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"></textarea>
                        <select [(ngModel)]="projStatus" class="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                          <option value="published">Published</option>
                          <option value="draft">Draft</option>
                        </select>
                        <div>
                          <label class="block text-xs font-semibold text-navy-900">Cover Image (optional, PNG/JPEG/WebP)</label>
                          <input type="file" accept="image/png,image/jpeg,image/webp" (change)="onProjectThumbPicked($event)" class="mt-1 block w-full text-xs text-slate-600" />
                        </div>
                      </div>
                      <div class="mt-6 flex justify-end gap-3 border-t border-slate-200 pt-4">
                        <button type="button" (click)="projectModalOpen.set(false)" class="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                        <button type="button" (click)="saveProject()" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Save Project</button>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- RESUME -->
            @if (tab() === 'resume') {
              <div class="space-y-6">
                <h1 class="text-xl font-semibold text-navy-950">Resume Management</h1>
                <form (ngSubmit)="uploadResume()" class="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
                  <div class="grid gap-4 sm:grid-cols-2">
                    <input [(ngModel)]="resumeTitle" name="rTitle" required placeholder="Resume title" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                    <input [(ngModel)]="resumeVersion" name="rVer" required placeholder="Version label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <input type="file" accept=".pdf,application/pdf" (change)="onResumeFilePicked($event)" class="block text-xs text-slate-600" />
                  <button type="submit" class="rounded-md bg-navy-900 px-5 py-2 text-xs font-semibold text-white">Upload & Publish Resume</button>
                </form>

                <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  @for (r of resumes(); track r.id) {
                    <li class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                      <div>
                        <p class="text-sm font-semibold text-navy-950">{{ r.title }} · {{ r.versionLabel }}</p>
                        <p class="font-mono text-xs tabular-nums text-slate-500">{{ r.status }} · {{ fmtBytes(r.fileSizeBytes) }}</p>
                      </div>
                      <div class="flex gap-3 text-xs">
                        <button type="button" (click)="previewResume(r)" class="text-navy-900 hover:underline">Preview</button>
                        @if (r.status !== 'published') {
                          <button type="button" (click)="publishResume(r.id)" class="font-semibold text-navy-900 hover:underline">Publish</button>
                        }
                        <button type="button" (click)="deleteResume(r.id)" class="text-red-600 hover:underline">Delete</button>
                      </div>
                    </li>
                  }
                </ul>
              </div>
            }

            <!-- FULL CMS SETTINGS -->
            @if (tab() === 'settings' && settingsDraft(); as s) {
              <div class="space-y-6">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 class="text-xl font-semibold text-navy-950">Website Content & CMS</h1>
                    <p class="mt-1 text-sm text-slate-600">Control every public section, label, image, list, category, and SEO tag.</p>
                  </div>
                  <button type="button" (click)="saveSettings()" class="rounded-md bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-navy-800">
                    Save All Changes
                  </button>
                </div>

                <div class="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
                  @for (st of settingsSubTabs; track st.id) {
                    <button
                      type="button"
                      (click)="settingsSubTab.set(st.id)"
                      class="rounded-md px-3 py-1.5 text-xs font-semibold transition-colors"
                      [class]="settingsSubTab() === st.id ? 'bg-navy-900 text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'"
                    >
                      {{ st.label }}
                    </button>
                  }
                </div>

                @if (settingsSubTab() === 'hero') {
                  <div class="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
                    <div class="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
                      <img [src]="s.heroImageUrl || defaultHeroImage" alt="Hero preview" class="h-24 w-36 rounded border border-slate-200 object-cover" />
                      <div class="space-y-2">
                        <p class="text-xs font-semibold text-navy-900">Homepage Hero Image (PNG/JPEG/WebP, max 5 MB)</p>
                        <div class="flex flex-wrap gap-2">
                          <label class="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                            Upload Image
                            <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" (change)="onHeroImagePicked($event)" />
                          </label>
                          <button type="button" (click)="resetHeroImage()" class="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
                            Reset to Default
                          </button>
                        </div>
                      </div>
                    </div>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Full Name</label>
                        <input [(ngModel)]="s.fullName" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Experience Years</label>
                        <input [(ngModel)]="s.experienceYears" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Professional Headline</label>
                      <input [(ngModel)]="s.headline" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Homepage Introduction</label>
                      <textarea [(ngModel)]="s.intro" rows="3" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                    </div>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Primary Hero CTA Label</label>
                        <input [(ngModel)]="s.heroPrimaryCtaLabel" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Secondary Hero CTA Label</label>
                        <input [(ngModel)]="s.heroSecondaryCtaLabel" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Location</label>
                        <input [(ngModel)]="s.location" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Availability Note</label>
                        <input [(ngModel)]="s.availabilityNote" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Public Email</label>
                        <input [(ngModel)]="s.email" type="email" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">LinkedIn URL</label>
                        <input [(ngModel)]="s.linkedinUrl" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                  </div>
                }

                @if (settingsSubTab() === 'sections') {
                  <div class="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
                    <div>
                      <h2 class="text-sm font-semibold text-navy-950">Homepage Section Visibility</h2>
                      <div class="mt-3 grid gap-3 sm:grid-cols-2">
                        @for (opt of visibilityOptions; track opt.key) {
                          <label class="flex items-center gap-3 rounded border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
                            <input type="checkbox" [(ngModel)]="s.sectionVisibility[opt.key]" class="h-4 w-4 rounded border-slate-300 text-navy-900" />
                            <span>{{ opt.label }}</span>
                          </label>
                        }
                      </div>
                    </div>
                    <div class="border-t border-slate-100 pt-5">
                      <h2 class="text-sm font-semibold text-navy-950">Stats Row Labels</h2>
                      <div class="mt-3 grid gap-4 sm:grid-cols-2">
                        <input [(ngModel)]="s.statsLabels.experienceLabel" placeholder="Experience stat label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.statsLabels.projectsLabel" placeholder="Projects stat label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.statsLabels.categoriesLabel" placeholder="Categories stat label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.statsLabels.documentsLabel" placeholder="Documents stat label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                    <div class="border-t border-slate-100 pt-5">
                      <h2 class="text-sm font-semibold text-navy-950">Section Kickers & Headings</h2>
                      <div class="mt-3 grid gap-4 sm:grid-cols-2">
                        <input [(ngModel)]="s.aboutKicker" placeholder="About kicker" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.aboutCtaLabel" placeholder="About link label" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.skillsKicker" placeholder="Skills kicker" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.skillsHeading" placeholder="Skills heading" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.projectsKicker" placeholder="Projects kicker" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.projectsHeading" placeholder="Projects heading" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.portfolioKicker" placeholder="Portfolio kicker" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                        <input [(ngModel)]="s.portfolioHeading" placeholder="Portfolio heading" class="rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                  </div>
                }

                @if (settingsSubTab() === 'about') {
                  <div class="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">About Heading</label>
                      <input [(ngModel)]="s.aboutHeading" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div class="space-y-3 border-t border-slate-100 pt-4">
                      <div class="flex items-center justify-between">
                        <h2 class="text-sm font-semibold text-navy-950">About Paragraphs</h2>
                        <button type="button" (click)="addAboutParagraph()" class="text-xs font-semibold text-navy-900 hover:underline">+ Add Paragraph</button>
                      </div>
                      @for (p of s.aboutParagraphs; track $index) {
                        <div class="flex gap-2">
                          <textarea [(ngModel)]="s.aboutParagraphs[$index]" rows="3" class="flex-1 rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                          @if (s.aboutParagraphs.length > 1) {
                            <button type="button" (click)="removeAboutParagraph($index)" class="self-start rounded border border-red-200 px-2 py-1 text-xs text-red-700">Remove</button>
                          }
                        </div>
                      }
                    </div>
                    <div class="space-y-3 border-t border-slate-100 pt-4">
                      <div class="flex items-center justify-between">
                        <h2 class="text-sm font-semibold text-navy-950">Experience Highlights</h2>
                        <button type="button" (click)="addHighlight()" class="text-xs font-semibold text-navy-900 hover:underline">+ Add Highlight</button>
                      </div>
                      @for (h of s.experienceHighlights; track $index) {
                        <div class="space-y-2 rounded border border-slate-200 p-4">
                          <div class="flex gap-2">
                            <input [(ngModel)]="h.title" placeholder="Title" class="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm" />
                            @if (s.experienceHighlights.length > 1) {
                              <button type="button" (click)="removeHighlight($index)" class="rounded border border-red-200 px-2 py-1 text-xs text-red-700">Remove</button>
                            }
                          </div>
                          <textarea [(ngModel)]="h.summary" rows="2" placeholder="Summary" class="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"></textarea>
                        </div>
                      }
                    </div>
                  </div>
                }

                @if (settingsSubTab() === 'skills') {
                  <div class="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Skills Subtitle</label>
                      <textarea [(ngModel)]="s.skillsSubtitle" rows="2" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                    </div>
                    <div class="space-y-4 border-t border-slate-100 pt-4">
                      <div class="flex items-center justify-between">
                        <h2 class="text-sm font-semibold text-navy-950">Skill Groups (one skill per line)</h2>
                        <button type="button" (click)="addSkillGroup()" class="text-xs font-semibold text-navy-900 hover:underline">+ Add Group</button>
                      </div>
                      @for (g of s.skillGroups; track $index) {
                        <div class="space-y-2 rounded border border-slate-200 p-4">
                          <div class="flex gap-2">
                            <input [(ngModel)]="g.group" placeholder="Group name" class="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm font-medium" />
                            @if (s.skillGroups.length > 1) {
                              <button type="button" (click)="removeSkillGroup($index)" class="rounded border border-red-200 px-2 py-1 text-xs text-red-700">Remove</button>
                            }
                          </div>
                          <textarea
                            [ngModel]="g.items.join('\n')"
                            (ngModelChange)="updateSkillGroupItems($index, $event)"
                            rows="4"
                            class="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                          ></textarea>
                        </div>
                      }
                    </div>
                    <div class="space-y-2 border-t border-slate-100 pt-4">
                      <label class="block text-sm font-semibold text-navy-950">Tools (one per line)</label>
                      <textarea
                        [ngModel]="s.tools.join('\n')"
                        (ngModelChange)="updateTools($event)"
                        rows="4"
                        class="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      ></textarea>
                    </div>
                    <div class="space-y-2 border-t border-slate-100 pt-4">
                      <label class="block text-sm font-semibold text-navy-950">Portfolio Categories (one per line)</label>
                      <textarea
                        [ngModel]="s.categories.join('\n')"
                        (ngModelChange)="updateCategories($event)"
                        rows="6"
                        class="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      ></textarea>
                    </div>
                  </div>
                }

                @if (settingsSubTab() === 'pages') {
                  <div class="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Projects Page Introduction</label>
                      <textarea [(ngModel)]="s.projectsPageIntro" rows="3" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Portfolio Library Introduction</label>
                      <textarea [(ngModel)]="s.portfolioPageIntro" rows="3" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                    </div>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Contact Banner Heading</label>
                        <input [(ngModel)]="s.contactBannerHeading" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Contact Banner Button Label</label>
                        <input [(ngModel)]="s.contactBannerButtonLabel" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Footer Copyright Note</label>
                      <input [(ngModel)]="s.footerCopyrightNote" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                  </div>
                }

                @if (settingsSubTab() === 'seo') {
                  <div class="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">Browser / SEO Title</label>
                      <input [(ngModel)]="s.seoTitle" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-navy-900">SEO Meta Description</label>
                      <textarea [(ngModel)]="s.seoDescription" rows="3" class="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"></textarea>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- MESSAGES -->
            @if (tab() === 'messages') {
              <div class="space-y-5">
                <h1 class="text-xl font-semibold text-navy-950">Contact Inquiries</h1>
                <div class="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  @for (m of messages(); track m.id) {
                    <div class="p-5">
                      <div class="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p class="text-xs text-slate-500">{{ m.name }} · {{ m.email }} · {{ fmtDate(m.createdAt) }}</p>
                          <h2 class="mt-1 text-sm font-semibold text-navy-950">{{ m.subject }}</h2>
                          <p class="mt-2 text-sm text-slate-700">{{ m.message }}</p>
                        </div>
                        <div class="flex gap-3 text-xs">
                          <button type="button" (click)="toggleMessageRead(m)" class="text-navy-900 hover:underline">{{ m.isRead ? 'Mark Unread' : 'Mark Read' }}</button>
                          <button type="button" (click)="deleteMessage(m.id)" class="text-red-600 hover:underline">Delete</button>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              </div>
            }

            <!-- LIVE PREVIEW -->
            @if (tab() === 'preview') {
              <div class="space-y-6">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 class="text-xl font-semibold text-navy-950">Live Portfolio Preview</h1>
                    <p class="mt-1 text-xs text-slate-500">
                      Preview your live CMS content across screen sizes — works even when your portfolio is set to Private.
                    </p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <div class="flex rounded-md border border-slate-200 bg-white p-0.5 text-xs font-medium">
                      <button type="button" (click)="previewViewport.set('desktop')" class="rounded px-2.5 py-1" [class]="previewViewport() === 'desktop' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-navy-950'">Desktop</button>
                      <button type="button" (click)="previewViewport.set('tablet')" class="rounded px-2.5 py-1" [class]="previewViewport() === 'tablet' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-navy-950'">Tablet</button>
                      <button type="button" (click)="previewViewport.set('mobile')" class="rounded px-2.5 py-1" [class]="previewViewport() === 'mobile' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-navy-950'">Mobile</button>
                    </div>
                    <button type="button" (click)="selectTab('preview')" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-950 hover:bg-slate-50">
                      Refresh
                    </button>
                    <a [routerLink]="previewRoute()" class="rounded-md bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800">
                      Open Page
                    </a>
                  </div>
                </div>

                <div class="flex flex-wrap gap-2">
                  @for (p of previewPages; track p.path) {
                    <button
                      type="button"
                      (click)="previewRoute.set(p.path)"
                      class="rounded-md border px-3 py-1.5 text-xs font-medium"
                      [class]="previewRoute() === p.path ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-navy-900'"
                    >
                      {{ p.label }}
                    </button>
                  }
                </div>

                <div class="flex justify-center rounded-lg border border-slate-200 bg-slate-200/60 p-4">
                  @if (settingsDraft(); as site) {
                    <div
                      class="w-full overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm transition-all"
                      [class]="previewViewport() === 'mobile' ? 'max-w-[390px]' : previewViewport() === 'tablet' ? 'max-w-[768px]' : 'max-w-full'"
                    >
                      <div class="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
                        <span class="text-sm font-semibold text-navy-950">{{ site.fullName }}</span>
                        <span class="text-xs text-slate-500">
                          {{ accessSettings()?.visibility === 'private' ? 'Private Mode Preview' : 'Public Site Preview' }}
                        </span>
                      </div>

                      @if (previewRoute() === '/') {
                        <div class="bg-navy-950 px-6 py-10 text-white">
                          <p class="text-xs font-medium text-slate-300">{{ site.headline }}</p>
                          <h2 class="mt-2 text-2xl font-semibold">{{ site.fullName }}</h2>
                          <p class="mt-2 max-w-xl text-sm text-slate-300">{{ site.intro }}</p>
                        </div>
                        <div class="grid gap-4 p-6 sm:grid-cols-3">
                          <div class="rounded-md border border-slate-200 p-4">
                            <p class="text-xs text-slate-500">{{ site.statsLabels.documentsLabel }}</p>
                            <p class="mt-1 text-xl font-semibold text-navy-950">{{ publishedDocCount() }}</p>
                          </div>
                          <div class="rounded-md border border-slate-200 p-4">
                            <p class="text-xs text-slate-500">{{ site.statsLabels.projectsLabel }}</p>
                            <p class="mt-1 text-xl font-semibold text-navy-950">{{ publishedProjectCount() }}</p>
                          </div>
                          <div class="rounded-md border border-slate-200 p-4">
                            <p class="text-xs text-slate-500">{{ site.statsLabels.experienceLabel }}</p>
                            <p class="mt-1 text-xl font-semibold text-navy-950">{{ site.experienceYears }}</p>
                          </div>
                        </div>
                      } @else if (previewRoute() === '/about') {
                        <div class="space-y-4 p-6">
                          <p class="text-xs font-semibold text-navy-700">{{ site.aboutKicker }}</p>
                          <h2 class="text-xl font-semibold text-navy-950">{{ site.aboutHeading }}</h2>
                          @for (para of site.aboutParagraphs; track $index) {
                            <p class="text-sm leading-relaxed text-slate-600">{{ para }}</p>
                          }
                        </div>
                      } @else if (previewRoute() === '/projects') {
                        <div class="space-y-4 p-6">
                          <h2 class="text-xl font-semibold text-navy-950">{{ site.projectsHeading }}</h2>
                          <p class="text-sm text-slate-600">{{ site.projectsPageIntro }}</p>
                          <div class="grid gap-3 sm:grid-cols-2">
                            @for (proj of projects(); track proj.id) {
                              <div class="rounded-md border border-slate-200 p-4">
                                <p class="text-xs font-medium text-slate-500">{{ proj.industry }} · {{ proj.status }}</p>
                                <p class="mt-1 text-sm font-semibold text-navy-950">{{ proj.title }}</p>
                                <p class="mt-1 line-clamp-2 text-xs text-slate-600">{{ proj.description }}</p>
                              </div>
                            }
                          </div>
                        </div>
                      } @else if (previewRoute() === '/portfolio') {
                        <div class="space-y-4 p-6">
                          <h2 class="text-xl font-semibold text-navy-950">{{ site.portfolioHeading }}</h2>
                          <p class="text-sm text-slate-600">{{ site.portfolioPageIntro }}</p>
                          <div class="grid gap-3 sm:grid-cols-2">
                            @for (doc of docs().slice(0, 6); track doc.id) {
                              <div class="rounded-md border border-slate-200 p-4">
                                <p class="text-xs font-medium text-slate-500">{{ doc.category }} · {{ doc.status }}</p>
                                <p class="mt-1 text-sm font-semibold text-navy-950">{{ doc.title }}</p>
                              </div>
                            }
                          </div>
                        </div>
                      } @else {
                        <div class="space-y-3 p-6">
                          <h2 class="text-xl font-semibold text-navy-950">{{ site.contactBannerHeading }}</h2>
                          <p class="text-sm text-slate-600">{{ site.availabilityNote }}</p>
                          <p class="text-xs text-slate-500">{{ site.email }} · {{ site.location }}</p>
                        </div>
                      }

                      <div class="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                        © {{ site.fullName }}. {{ site.footerCopyrightNote }}
                      </div>
                    </div>
                  }
                </div>
              </div>
            }

            <!-- SHARE & VISIBILITY -->
            @if (tab() === 'share') {
              <div class="space-y-8">
                <div>
                  <h1 class="text-xl font-semibold text-navy-950">Visibility & Share Links</h1>
                  <p class="mt-1 text-xs text-slate-500">
                    Control whether your portfolio is publicly accessible or private, and generate shareable links for everyone or specific invited email addresses.
                  </p>
                </div>

                @if (accessSettings(); as acc) {
                  <div class="grid gap-4 sm:grid-cols-2">
                    <button
                      type="button"
                      (click)="setVisibility('public')"
                      [disabled]="savingVisibility()"
                      class="rounded-lg border p-5 text-left transition-colors"
                      [class]="acc.visibility === 'public' ? 'border-emerald-600 bg-emerald-50/50' : 'border-slate-200 bg-white hover:border-slate-300'"
                    >
                      <div class="flex items-center justify-between">
                        <span class="text-sm font-semibold text-navy-950">Public Portfolio</span>
                        @if (acc.visibility === 'public') {
                          <span class="text-xs font-semibold text-emerald-700">Active</span>
                        }
                      </div>
                      <p class="mt-1.5 text-xs leading-relaxed text-slate-600">
                        Anyone with the portfolio URL can browse your published samples, projects, and resume.
                      </p>
                    </button>

                    <button
                      type="button"
                      (click)="setVisibility('private')"
                      [disabled]="savingVisibility()"
                      class="rounded-lg border p-5 text-left transition-colors"
                      [class]="acc.visibility === 'private' ? 'border-amber-600 bg-amber-50/50' : 'border-slate-200 bg-white hover:border-slate-300'"
                    >
                      <div class="flex items-center justify-between">
                        <span class="text-sm font-semibold text-navy-950">Private Portfolio</span>
                        @if (acc.visibility === 'private') {
                          <span class="text-xs font-semibold text-amber-800">Active</span>
                        }
                      </div>
                      <p class="mt-1.5 text-xs leading-relaxed text-slate-600">
                        Hidden from the public. Only you (when signed in) and visitors with an active share link can access it.
                      </p>
                    </button>
                  </div>

                  <form (ngSubmit)="submitShareLink()" class="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
                    <h2 class="text-sm font-semibold text-navy-950">Generate New Share Link</h2>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Link Label</label>
                        <input [(ngModel)]="newShareLabel" name="newShareLabel" type="text" required placeholder="e.g. Recruiter Packet — Acme Corp" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none" />
                      </div>
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Expiration Date (optional)</label>
                        <input [(ngModel)]="newShareExpires" name="newShareExpires" type="date" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none" />
                      </div>
                    </div>

                    <div class="grid gap-3 sm:grid-cols-2">
                      <label class="flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs" [class]="newShareAccessType === 'anyone' ? 'border-navy-900 bg-slate-50' : 'border-slate-200'">
                        <input type="radio" name="shareAccessType" [(ngModel)]="newShareAccessType" value="anyone" class="mt-0.5" />
                        <span>
                          <span class="block font-semibold text-navy-950">Anyone with the link</span>
                          <span class="text-slate-500">No login required to open the portfolio.</span>
                        </span>
                      </label>
                      <label class="flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs" [class]="newShareAccessType === 'email' ? 'border-navy-900 bg-slate-50' : 'border-slate-200'">
                        <input type="radio" name="shareAccessType" [(ngModel)]="newShareAccessType" value="email" class="mt-0.5" />
                        <span>
                          <span class="block font-semibold text-navy-950">Specific people (by email)</span>
                          <span class="text-slate-500">Visitors must verify their Google email to view.</span>
                        </span>
                      </label>
                    </div>

                    @if (newShareAccessType === 'email') {
                      <div>
                        <label class="block text-xs font-semibold text-navy-900">Allowed Email Addresses</label>
                        <textarea [(ngModel)]="newShareEmails" name="newShareEmails" rows="2" placeholder="hiring@company.com, lead@agency.com" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none"></textarea>
                        <p class="mt-1 text-xs text-slate-500">Separate multiple emails with commas or new lines.</p>
                      </div>
                    }

                    <button type="submit" [disabled]="creatingShare()" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                      {{ creatingShare() ? 'Creating...' : 'Generate Share Link' }}
                    </button>
                  </form>

                  <div class="overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div class="border-b border-slate-200 px-6 py-4">
                      <h2 class="text-sm font-semibold text-navy-950">Share Links ({{ acc.shareLinks.length }})</h2>
                    </div>
                    @if (acc.shareLinks.length === 0) {
                      <p class="px-6 py-8 text-center text-xs text-slate-500">No share links created yet.</p>
                    } @else {
                      <div class="divide-y divide-slate-200">
                        @for (link of acc.shareLinks; track link.id) {
                          <div class="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                            <div class="min-w-0 space-y-1">
                              <div class="flex flex-wrap items-center gap-2">
                                <p class="text-sm font-semibold text-navy-950">{{ link.label }}</p>
                                <span class="text-xs font-medium" [class]="link.revoked ? 'text-red-600' : 'text-emerald-700'">
                                  {{ link.revoked ? 'Revoked' : 'Active' }}
                                </span>
                              </div>
                              <p class="text-xs text-slate-500">
                                {{ link.accessType === 'email' ? ('Restricted to: ' + link.allowedEmails.join(', ')) : 'Anyone with link' }}
                                · {{ link.accessCount }} views
                                @if (link.expiresAt) {
                                  · Expires {{ fmtDate(link.expiresAt) }}
                                }
                              </p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2 text-xs">
                              <button type="button" (click)="copyShareUrl(link.id, link.token)" class="rounded border border-slate-300 px-2.5 py-1 font-medium text-navy-950 hover:bg-slate-50">
                                {{ copiedLinkId() === link.id ? 'Copied' : 'Copy Link' }}
                              </button>
                              <button type="button" (click)="toggleShareRevoked(link.id, !link.revoked)" class="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50">
                                {{ link.revoked ? 'Reactivate' : 'Revoke' }}
                              </button>
                              <button type="button" (click)="removeShareLink(link.id)" class="px-2 py-1 font-medium text-red-600 hover:underline">
                                Delete
                              </button>
                            </div>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }

            <!-- CREDENTIALS -->
            @if (tab() === 'security') {
              <div class="max-w-lg space-y-6">
                <div>
                  <h1 class="text-xl font-semibold text-navy-950">Admin Credentials</h1>
                  <p class="mt-1 text-xs text-slate-500">
                    Update the username and password used to sign in to this CMS console alongside Google Sign-In.
                  </p>
                </div>
                <form (ngSubmit)="submitChangeCredentials()" class="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
                  <div>
                    <label class="block text-xs font-semibold text-navy-900">New Username</label>
                    <input [(ngModel)]="newCredUsername" name="newCredUsername" type="text" required minlength="3" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-navy-900">New Password</label>
                    <input [(ngModel)]="newCredPassword" name="newCredPassword" type="password" required minlength="8" autocomplete="new-password" placeholder="Minimum 8 characters" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-navy-900">Confirm Password</label>
                    <input [(ngModel)]="newCredConfirm" name="newCredConfirm" type="password" required minlength="8" autocomplete="new-password" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none" />
                  </div>
                  <button type="submit" [disabled]="savingCreds()" class="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                    {{ savingCreds() ? 'Updating...' : 'Update Credentials' }}
                  </button>
                </form>
              </div>
            }
          </main>
        </div>
      </div>
    }
  `,
})
export class AdminComponent {
  readonly auth = inject(AuthService);
  readonly api = inject(PortfolioApiService);
  private readonly pdfViewer = inject(PdfViewerService);

  readonly fmtBytes = formatBytes;
  readonly fmtDate = formatDateShort;
  readonly isSpreadsheet = isSpreadsheetFilename;
  readonly defaultHeroImage = DEFAULT_HERO_IMAGE_URL;

  readonly navItems: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'preview', label: 'Live Preview' },
    { id: 'upload', label: 'Upload PDF' },
    { id: 'documents', label: 'Portfolio Library' },
    { id: 'projects', label: 'Projects' },
    { id: 'resume', label: 'Resume' },
    { id: 'settings', label: 'Website Content' },
    { id: 'share', label: 'Share & Visibility' },
    { id: 'security', label: 'Credentials' },
    { id: 'messages', label: 'Inquiries' },
  ];

  readonly previewPages: Array<{ path: string; label: string }> = [
    { path: '/', label: 'Home' },
    { path: '/about', label: 'About' },
    { path: '/projects', label: 'Projects' },
    { path: '/portfolio', label: 'Portfolio Library' },
    { path: '/contact', label: 'Contact' },
  ];

  readonly settingsSubTabs: Array<{ id: SettingsSubTab; label: string }> = [
    { id: 'hero', label: 'Hero & Identity' },
    { id: 'sections', label: 'Sections & Visibility' },
    { id: 'about', label: 'About & Highlights' },
    { id: 'skills', label: 'Skills, Tools & Categories' },
    { id: 'pages', label: 'Pages, CTA & Footer' },
    { id: 'seo', label: 'SEO Metadata' },
  ];

  readonly visibilityOptions: Array<{ key: keyof SectionVisibility; label: string }> = [
    { key: 'showStatsRow', label: 'Stats Row' },
    { key: 'showAboutSection', label: 'About & Highlights Section' },
    { key: 'showSkillsSection', label: 'Skills & Tools Section' },
    { key: 'showProjectsSection', label: 'Featured Projects Section' },
    { key: 'showRecentDocsSection', label: 'Latest Samples Section' },
    { key: 'showContactBanner', label: 'Bottom Contact Banner' },
  ];

  readonly tab = signal<AdminTab>('overview');
  readonly settingsSubTab = signal<SettingsSubTab>('hero');
  readonly overview = signal<AdminOverview | null>(null);
  readonly docs = signal<PortfolioDocument[]>([]);
  readonly projects = signal<PortfolioProject[]>([]);
  readonly resumes = signal<ResumeDocument[]>([]);
  readonly messages = signal<ContactMessage[]>([]);
  readonly settingsDraft = signal<SiteContent | null>(null);
  readonly accessSettings = signal<PortfolioAccessSettingsDTO | null>(null);
  readonly previewViewport = signal<'desktop' | 'tablet' | 'mobile'>('desktop');
  readonly previewRoute = signal<string>('/');
  readonly savingVisibility = signal(false);
  readonly creatingShare = signal(false);
  readonly copiedLinkId = signal<string | null>(null);
  readonly savingCreds = signal(false);
  readonly uploadQueue = signal<UploadQueueItem[]>([]);
  readonly dragging = signal(false);
  readonly feedbackError = signal<string | null>(null);
  readonly feedbackSuccess = signal<string | null>(null);

  readonly publishedDocCount = computed(() => this.docs().filter((d) => d.status === 'published').length);
  readonly publishedProjectCount = computed(() => this.projects().filter((p) => p.status === 'published').length);

  readonly categories = computed(() => {
    const list = this.settingsDraft()?.categories ?? this.api.siteContent().categories;
    return list.length ? list : [...PORTFOLIO_CATEGORIES];
  });
  readonly projectNames = computed(() => this.projects().map((p) => p.title));

  newShareLabel = '';
  newShareAccessType: ShareLinkAccessType = 'anyone';
  newShareEmails = '';
  newShareExpires = '';

  newCredUsername = '';
  newCredPassword = '';
  newCredConfirm = '';

  readonly docSearch = signal('');
  readonly docCategoryFilter = signal('All');
  readonly docStatusFilter = signal('all');
  readonly confirmDeleteDocId = signal<string | null>(null);
  private pendingReplaceDocId: string | null = null;

  readonly editingDoc = signal<PortfolioDocument | null>(null);
  editDocTitle = '';
  editDocDescription = '';
  editDocCategory = '';
  editDocProject = '';
  editDocAuthor = '';
  editDocTags = '';
  editDocThumb: File | null = null;
  readonly editDocCategoryOptions = computed(() => {
    const opts = this.categories();
    return this.editDocCategory && !opts.includes(this.editDocCategory)
      ? [this.editDocCategory, ...opts]
      : opts;
  });

  readonly projectModalOpen = signal(false);
  readonly editingProjectId = signal<string | null>(null);
  readonly confirmDeleteProjectId = signal<string | null>(null);
  projTitle = '';
  projIndustry = '';
  projDescription = '';
  projContribution = '';
  projStatus: 'draft' | 'published' = 'published';
  projOrder = 1;
  projThumb: File | null = null;

  loginUsername = '';
  loginPassword = '';
  confirmPassword = '';

  resumeTitle = 'Tapas Kumar Ghosh — Resume';
  resumeVersion = '2026 Edition';
  resumeFile: File | null = null;

  constructor() {
    effect(() => {
      if (this.auth.adminVerified()) {
        void this.loadTabData(this.tab());
      }
    });
  }

  async submitPasswordLogin(): Promise<void> {
    if (this.auth.needsFirstRunSetup() && this.loginPassword !== this.confirmPassword) {
      this.auth.authError.set('Passwords do not match.');
      return;
    }
    const ok = await this.auth.loginWithPassword(
      this.loginUsername,
      this.loginPassword,
      this.auth.needsFirstRunSetup(),
    );
    if (ok) {
      this.loginPassword = '';
      this.confirmPassword = '';
    }
  }

  async signIn(): Promise<void> {
    await this.auth.signInWithGoogle();
  }

  async signOut(): Promise<void> {
    await this.auth.logout();
  }

  selectTab(next: AdminTab): void {
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);
    this.tab.set(next);
    void this.loadTabData(next);
  }

  private async loadTabData(t: AdminTab): Promise<void> {
    if (!this.auth.adminVerified()) return;
    try {
      if (t === 'overview') {
        const [ov, acc] = await Promise.all([
          this.api.getAdminOverview(),
          this.api.getAdminAccessSettings(),
        ]);
        this.overview.set(ov);
        this.accessSettings.set(acc);
      }
      if (t === 'preview') {
        const [s, p, d, acc] = await Promise.all([
          this.api.getAdminSettings(),
          this.api.getAdminProjects(),
          this.api.getAdminDocuments({}),
          this.api.getAdminAccessSettings(),
        ]);
        this.settingsDraft.set(s.content);
        this.projects.set(p.projects);
        this.docs.set(d.documents);
        this.accessSettings.set(acc);
      }
      if (t === 'share') this.accessSettings.set(await this.api.getAdminAccessSettings());
      if (t === 'upload') {
        const [s, p] = await Promise.all([this.api.getAdminSettings(), this.api.getAdminProjects()]);
        this.settingsDraft.set(s.content);
        this.projects.set(p.projects);
      }
      if (t === 'documents') {
        await this.reloadDocuments();
        if (!this.settingsDraft()) this.settingsDraft.set((await this.api.getAdminSettings()).content);
        if (this.projects().length === 0) this.projects.set((await this.api.getAdminProjects()).projects);
      }
      if (t === 'projects') this.projects.set((await this.api.getAdminProjects()).projects);
      if (t === 'resume') this.resumes.set((await this.api.getAdminResumes()).resumes);
      if (t === 'settings') this.settingsDraft.set((await this.api.getAdminSettings()).content);
      if (t === 'messages') this.messages.set((await this.api.getAdminMessages()).messages);
    } catch {
      this.feedbackError.set('Unable to load data for this section.');
    }
  }

  async setVisibility(next: PortfolioVisibility): Promise<void> {
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);
    this.savingVisibility.set(true);
    try {
      const updated = await this.api.setPortfolioVisibility(next);
      this.accessSettings.set(updated);
      this.api.portfolioVisibility.set(updated.visibility);
      this.feedbackSuccess.set(`Portfolio is now ${updated.visibility === 'private' ? 'Private' : 'Public'}.`);
    } catch {
      this.feedbackError.set('Unable to update portfolio visibility.');
    } finally {
      this.savingVisibility.set(false);
    }
  }

  async submitShareLink(): Promise<void> {
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);
    const allowedEmails =
      this.newShareAccessType === 'email'
        ? this.newShareEmails
            .split(/[\n,;]+/)
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        : [];
    if (this.newShareAccessType === 'email' && allowedEmails.length === 0) {
      this.feedbackError.set('Enter at least one allowed email address for a restricted link.');
      return;
    }
    this.creatingShare.set(true);
    try {
      const res = await this.api.createShareLink({
        label: this.newShareLabel.trim(),
        accessType: this.newShareAccessType,
        allowedEmails,
        expiresAt: this.newShareExpires ? new Date(`${this.newShareExpires}T23:59:59Z`).toISOString() : null,
      });
      this.accessSettings.set(res.settings);
      this.newShareLabel = '';
      this.newShareEmails = '';
      this.newShareExpires = '';
      this.feedbackSuccess.set('Share link created.');
    } catch {
      this.feedbackError.set('Unable to create share link.');
    } finally {
      this.creatingShare.set(false);
    }
  }

  async toggleShareRevoked(id: string, revoked: boolean): Promise<void> {
    try {
      const updated = await this.api.toggleShareLinkRevoked(id, revoked);
      this.accessSettings.set(updated);
    } catch {
      this.feedbackError.set('Unable to update share link status.');
    }
  }

  async removeShareLink(id: string): Promise<void> {
    try {
      const updated = await this.api.deleteShareLink(id);
      this.accessSettings.set(updated);
      this.feedbackSuccess.set('Share link deleted.');
    } catch {
      this.feedbackError.set('Unable to delete share link.');
    }
  }

  async copyShareUrl(id: string, token: string): Promise<void> {
    const url = `${window.location.origin}/?share=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      this.copiedLinkId.set(id);
      setTimeout(() => {
        if (this.copiedLinkId() === id) this.copiedLinkId.set(null);
      }, 2000);
    } catch {
      this.feedbackError.set('Unable to copy link to clipboard.');
    }
  }

  async submitChangeCredentials(): Promise<void> {
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);
    if (this.newCredPassword !== this.newCredConfirm) {
      this.feedbackError.set('Passwords do not match.');
      return;
    }
    this.savingCreds.set(true);
    try {
      const res = await this.api.changePassword(this.newCredUsername.trim(), this.newCredPassword);
      this.newCredPassword = '';
      this.newCredConfirm = '';
      this.feedbackSuccess.set(`Admin credentials updated for "${res.username}".`);
    } catch {
      this.feedbackError.set('Unable to update admin credentials.');
    } finally {
      this.savingCreds.set(false);
    }
  }

  async reloadDocuments(): Promise<void> {
    const res = await this.api.getAdminDocuments({
      category: this.docCategoryFilter(),
      status: this.docStatusFilter(),
      search: this.docSearch(),
    });
    this.docs.set(res.documents);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    this.addFiles(e.dataTransfer?.files ?? null);
  }

  onFilesPicked(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.addFiles(input.files);
    input.value = '';
  }

  onUploadThumbPicked(e: Event, item: UploadQueueItem): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    if (f && f.size > 5 * 1024 * 1024) {
      item.errorMessage = 'Thumbnail must be 5 MB or smaller.';
      return;
    }
    item.thumbnailFile = f;
    item.errorMessage = undefined;
  }

  private addFiles(files: FileList | null): void {
    if (!files) return;
    const defaultCategory = this.categories()[0] || PORTFOLIO_CATEGORIES[0];
    const added: UploadQueueItem[] = [];
    Array.from(files).forEach((file) => {
      const lower = file.name.toLowerCase();
      const supported =
        lower.endsWith('.pdf') ||
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls') ||
        lower.endsWith('.csv');
      if (!supported || file.size > 15 * 1024 * 1024) return;
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        thumbnailFile: null,
        title: file.name.replace(/\.(pdf|xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' ').trim(),
        description: '',
        category: defaultCategory,
        projectName: '',
        author: 'Tapas Kumar Ghosh',
        tags: '',
        progress: 0,
        state: 'ready',
      });
    });
    this.uploadQueue.update((prev) => [...prev, ...added]);
  }

  previewLocal(item: UploadQueueItem): void {
    this.pdfViewer.open({
      title: item.title || item.file.name,
      subtitle: 'Local preview (not yet uploaded)',
      pdfUrl: item.previewUrl,
      filename: item.file.name,
      requiresAuth: false,
    });
  }

  startUpload(item: UploadQueueItem, status: 'draft' | 'published'): void {
    const fd = new FormData();
    fd.append('pdf', item.file);
    if (item.thumbnailFile) fd.append('thumbnail', item.thumbnailFile);
    fd.append('title', item.title.trim());
    fd.append('description', item.description.trim());
    fd.append('category', item.category);
    fd.append('projectName', item.projectName.trim());
    fd.append('author', item.author.trim() || 'Tapas Kumar Ghosh');
    fd.append('tags', item.tags.trim());
    fd.append('status', status);

    item.state = 'uploading';
    item.progress = 5;
    item.sub = this.api.uploadDocumentWithProgress(fd).subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress && ev.total) {
          item.progress = Math.min(95, Math.round((ev.loaded / ev.total) * 100));
        } else if (ev.type === HttpEventType.Response) {
          item.state = 'done';
          item.progress = 100;
          void this.api.refreshPublicSite();
          void this.loadTabData('overview');
        }
      },
      error: () => {
        item.state = 'error';
        item.errorMessage = 'Upload failed. Please verify the PDF file and try again.';
      },
    });
  }

  cancelUpload(item: UploadQueueItem): void {
    item.sub?.unsubscribe();
    item.state = 'cancelled';
    item.progress = 0;
  }

  removeUploadItem(id: string): void {
    this.uploadQueue.update((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  }

  previewAdminDoc(doc: PortfolioDocument): void {
    this.pdfViewer.open({
      title: doc.title,
      subtitle: `${doc.category} · ${doc.status}`,
      pdfUrl: doc.pdfUrl,
      downloadUrl: doc.downloadUrl,
      filename: doc.originalFilename,
      requiresAuth: true,
    });
  }

  openEditDoc(doc: PortfolioDocument): void {
    this.editDocTitle = doc.title;
    this.editDocDescription = doc.description;
    this.editDocCategory = doc.category;
    this.editDocProject = doc.projectName;
    this.editDocAuthor = doc.author;
    this.editDocTags = doc.tags.join(', ');
    this.editDocThumb = null;
    this.editingDoc.set(doc);
  }

  onEditDocThumbPicked(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.editDocThumb = input.files?.[0] ?? null;
  }

  async saveEditDoc(): Promise<void> {
    const doc = this.editingDoc();
    if (!doc) return;
    try {
      const fd = new FormData();
      fd.append('title', this.editDocTitle.trim());
      fd.append('description', this.editDocDescription.trim());
      fd.append('category', this.editDocCategory);
      fd.append('projectName', this.editDocProject.trim());
      fd.append('author', this.editDocAuthor.trim());
      fd.append('tags', this.editDocTags.trim());
      if (this.editDocThumb) fd.append('thumbnail', this.editDocThumb);
      await this.api.updateDocument(doc.id, fd);
      this.editingDoc.set(null);
      this.feedbackSuccess.set('Document updated.');
      await this.reloadDocuments();
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Unable to update document.');
    }
  }

  triggerReplacePdf(docId: string, input: HTMLInputElement): void {
    this.pendingReplaceDocId = docId;
    input.click();
  }

  async onReplacePdfPicked(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const docId = this.pendingReplaceDocId;
    this.pendingReplaceDocId = null;
    input.value = '';
    if (!file || !docId) return;
    try {
      await this.api.replaceDocumentPdf(docId, file);
      this.feedbackSuccess.set('PDF file replaced.');
      await this.reloadDocuments();
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Failed to replace PDF file.');
    }
  }

  async toggleDocStatus(doc: PortfolioDocument, status: DocumentStatus): Promise<void> {
    await this.api.setDocumentStatus(doc.id, status);
    await this.reloadDocuments();
    await this.api.refreshPublicSite();
  }

  async deleteDoc(id: string): Promise<void> {
    await this.api.deleteDocument(id);
    this.confirmDeleteDocId.set(null);
    await this.reloadDocuments();
    await this.api.refreshPublicSite();
  }

  openNewProject(): void {
    this.editingProjectId.set(null);
    this.projTitle = '';
    this.projIndustry = '';
    this.projDescription = '';
    this.projContribution = '';
    this.projStatus = 'published';
    this.projOrder = this.projects().length + 1;
    this.projThumb = null;
    this.projectModalOpen.set(true);
  }

  openEditProject(p: PortfolioProject): void {
    this.editingProjectId.set(p.id);
    this.projTitle = p.title;
    this.projIndustry = p.industry;
    this.projDescription = p.description;
    this.projContribution = p.contribution;
    this.projStatus = p.status;
    this.projOrder = p.displayOrder;
    this.projThumb = null;
    this.projectModalOpen.set(true);
  }

  onProjectThumbPicked(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.projThumb = input.files?.[0] ?? null;
  }

  async saveProject(): Promise<void> {
    try {
      const fd = new FormData();
      fd.append('title', this.projTitle.trim());
      fd.append('industry', this.projIndustry.trim());
      fd.append('description', this.projDescription.trim());
      fd.append('contribution', this.projContribution.trim());
      fd.append('status', this.projStatus);
      fd.append('displayOrder', String(this.projOrder));
      if (this.projThumb) fd.append('thumbnail', this.projThumb);
      await this.api.saveProject(this.editingProjectId(), fd);
      this.projectModalOpen.set(false);
      this.feedbackSuccess.set('Project saved.');
      await this.loadTabData('projects');
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Unable to save project.');
    }
  }

  async deleteProject(id: string): Promise<void> {
    await this.api.deleteProject(id);
    this.confirmDeleteProjectId.set(null);
    await this.loadTabData('projects');
    await this.api.refreshPublicSite();
  }

  onResumeFilePicked(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.resumeFile = input.files?.[0] ?? null;
  }

  async uploadResume(): Promise<void> {
    if (!this.resumeFile) return;
    const fd = new FormData();
    fd.append('title', this.resumeTitle);
    fd.append('versionLabel', this.resumeVersion);
    fd.append('status', 'published');
    fd.append('pdf', this.resumeFile);
    await this.api.uploadResume(fd);
    this.resumeFile = null;
    this.feedbackSuccess.set('Resume uploaded and published.');
    await this.loadTabData('resume');
    await this.api.refreshPublicSite();
  }

  previewResume(r: ResumeDocument): void {
    this.pdfViewer.open({
      title: r.title,
      subtitle: `${r.versionLabel} · ${r.status}`,
      pdfUrl: r.pdfUrl,
      downloadUrl: r.downloadUrl,
      filename: r.originalFilename,
      requiresAuth: true,
    });
  }

  async publishResume(id: string): Promise<void> {
    await this.api.publishResume(id);
    await this.loadTabData('resume');
    await this.api.refreshPublicSite();
  }

  async deleteResume(id: string): Promise<void> {
    await this.api.deleteResume(id);
    await this.loadTabData('resume');
    await this.api.refreshPublicSite();
  }

  addAboutParagraph(): void {
    this.settingsDraft()?.aboutParagraphs.push('');
  }

  removeAboutParagraph(index: number): void {
    this.settingsDraft()?.aboutParagraphs.splice(index, 1);
  }

  addHighlight(): void {
    this.settingsDraft()?.experienceHighlights.push({ title: '', summary: '' });
  }

  removeHighlight(index: number): void {
    this.settingsDraft()?.experienceHighlights.splice(index, 1);
  }

  addSkillGroup(): void {
    this.settingsDraft()?.skillGroups.push({ group: 'New Skill Group', items: [] });
  }

  removeSkillGroup(index: number): void {
    this.settingsDraft()?.skillGroups.splice(index, 1);
  }

  updateSkillGroupItems(index: number, raw: string): void {
    const draft = this.settingsDraft();
    if (!draft) return;
    draft.skillGroups[index].items = raw.split('\n');
  }

  updateTools(raw: string): void {
    const draft = this.settingsDraft();
    if (!draft) return;
    draft.tools = raw.split('\n');
  }

  updateCategories(raw: string): void {
    const draft = this.settingsDraft();
    if (!draft) return;
    draft.categories = raw.split('\n');
  }

  async onHeroImagePicked(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    try {
      const res = await this.api.uploadHeroImage(file);
      this.settingsDraft.set(res.content);
      this.feedbackSuccess.set('Hero image uploaded.');
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Unable to upload hero image. Use PNG, JPEG, or WebP under 5 MB.');
    }
  }

  async resetHeroImage(): Promise<void> {
    try {
      const res = await this.api.resetHeroImage();
      this.settingsDraft.set(res.content);
      this.feedbackSuccess.set('Hero image reset to default.');
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Unable to reset hero image.');
    }
  }

  async saveSettings(): Promise<void> {
    const draft = this.settingsDraft();
    if (!draft) return;
    const cleaned: SiteContent = {
      ...draft,
      aboutParagraphs: draft.aboutParagraphs.map((p) => p.trim()).filter(Boolean),
      experienceHighlights: draft.experienceHighlights
        .map((h) => ({ title: h.title.trim(), summary: h.summary.trim() }))
        .filter((h) => h.title || h.summary),
      skillGroups: draft.skillGroups
        .map((g) => ({
          group: g.group.trim(),
          items: g.items.map((item) => item.trim()).filter(Boolean),
        }))
        .filter((g) => g.group),
      tools: draft.tools.map((t) => t.trim()).filter(Boolean),
      categories: draft.categories.map((c) => c.trim()).filter(Boolean),
    };
    try {
      const saved = await this.api.saveAdminSettings(cleaned);
      this.settingsDraft.set(saved.content);
      this.feedbackSuccess.set('All website content saved and published.');
      await this.api.refreshPublicSite();
    } catch {
      this.feedbackError.set('Unable to save website content. Please verify all fields.');
    }
  }

  async toggleMessageRead(m: ContactMessage): Promise<void> {
    await this.api.markMessageRead(m.id, !m.isRead);
    await this.loadTabData('messages');
  }

  async deleteMessage(id: string): Promise<void> {
    await this.api.deleteMessage(id);
    await this.loadTabData('messages');
  }
}
