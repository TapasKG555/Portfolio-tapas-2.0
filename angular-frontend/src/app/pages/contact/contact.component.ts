import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioApiService } from '../../services/portfolio-api.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main class="bg-white">
      <section class="border-b border-slate-200 bg-slate-50/70">
        <div class="mx-auto max-w-6xl px-6 py-16">
          <p class="text-xs font-semibold text-navy-700">Contact</p>
          <h1 class="mt-3 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">Get in touch</h1>
          <p class="mt-4 max-w-2xl text-sm text-slate-600">{{ api.siteContent().availabilityNote }}</p>
        </div>
      </section>

      <section class="mx-auto grid max-w-6xl gap-12 px-6 py-16 lg:grid-cols-12">
        <div class="space-y-4 lg:col-span-5 text-sm">
          <h2 class="font-semibold text-navy-950">Direct channels</h2>
          <p><a [href]="'mailto:' + api.siteContent().email" class="text-slate-700 hover:text-navy-900 hover:underline">{{ api.siteContent().email }}</a></p>
          @if (api.siteContent().linkedinUrl) {
            <p><a [href]="api.siteContent().linkedinUrl" target="_blank" rel="noopener noreferrer" class="text-slate-700 hover:text-navy-900 hover:underline">LinkedIn Profile</a></p>
          }
          @if (api.activeResume(); as resume) {
            <a [href]="resume.downloadUrl" [attr.download]="resume.originalFilename" class="inline-block rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900 hover:border-navy-900">
              Download Resume ({{ resume.versionLabel }})
            </a>
          }
        </div>

        <div class="lg:col-span-7">
          @if (submitted()) {
            <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-8">
              <h2 class="text-lg font-semibold text-emerald-950">Inquiry received</h2>
              <p class="mt-2 text-sm text-emerald-900/80">Thank you for reaching out. Your message has been saved securely.</p>
              <button type="button" (click)="submitted.set(false)" class="mt-4 rounded-md border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900">Send another message</button>
            </div>
          } @else {
            <form (ngSubmit)="submit()" class="space-y-5 rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
              <div class="grid gap-5 sm:grid-cols-2">
                <div>
                  <label class="block text-xs font-semibold text-navy-900">Full Name *</label>
                  <input required [(ngModel)]="name" name="name" class="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-navy-900">Email Address *</label>
                  <input type="email" required [(ngModel)]="email" name="email" class="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm" />
                </div>
              </div>
              <div class="grid gap-5 sm:grid-cols-2">
                <div>
                  <label class="block text-xs font-semibold text-navy-900">Organization</label>
                  <input [(ngModel)]="company" name="company" class="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-navy-900">Subject *</label>
                  <input required [(ngModel)]="subject" name="subject" class="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-navy-900">Message *</label>
                <textarea rows="5" required minlength="10" [(ngModel)]="message" name="message" class="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm"></textarea>
              </div>
              @if (error()) {
                <p class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{{ error() }}</p>
              }
              <button type="submit" [disabled]="submitting()" class="rounded-md bg-navy-900 px-6 py-3 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {{ submitting() ? 'Sending...' : 'Send Message' }}
              </button>
            </form>
          }
        </div>
      </section>
    </main>
  `,
})
export class ContactComponent {
  readonly api = inject(PortfolioApiService);

  name = '';
  email = '';
  company = '';
  subject = '';
  message = '';

  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.api.submitContactForm({
        name: this.name,
        email: this.email,
        company: this.company,
        subject: this.subject,
        message: this.message,
      });
      this.submitted.set(true);
      this.name = '';
      this.email = '';
      this.company = '';
      this.subject = '';
      this.message = '';
    } catch {
      this.error.set('Unable to submit your message. Please verify all fields and try again.');
    } finally {
      this.submitting.set(false);
    }
  }
}
