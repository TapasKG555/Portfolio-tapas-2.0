import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
  toDriver(val: Buffer): Buffer {
    return val;
  },
  fromDriver(val: Buffer): Buffer {
    return val;
  },
});

export const adminProfiles = pgTable('admin_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('viewer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const storedFiles = pgTable('stored_files', {
  id: uuid('id').defaultRandom().primaryKey(),
  bucket: text('bucket').notNull(), // 'portfolio-pdfs' | 'portfolio-thumbnails' | 'resume-files'
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const portfolioDocuments = pgTable(
  'portfolio_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull(),
    projectName: text('project_name').notNull().default(''),
    author: text('author').notNull().default('Tapas Kumar Ghosh'),
    tags: text('tags').array().notNull().default([]),
    fileId: uuid('file_id')
      .references(() => storedFiles.id)
      .notNull(),
    thumbnailFileId: uuid('thumbnail_file_id').references(() => storedFiles.id),
    originalFilename: text('original_filename').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    status: text('status').notNull().default('draft'), // 'draft' | 'published' | 'unpublished'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    publishedAt: timestamp('published_at'),
  },
  (table) => [
    index('idx_portfolio_docs_status').on(table.status),
    index('idx_portfolio_docs_category').on(table.category),
    index('idx_portfolio_docs_published_at').on(table.publishedAt),
  ],
);

export const portfolioProjects = pgTable('portfolio_projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  industry: text('industry').notNull(),
  contribution: text('contribution').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  thumbnailFileId: uuid('thumbnail_file_id').references(() => storedFiles.id),
  status: text('status').notNull().default('published'), // 'draft' | 'published'
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: jsonb('setting_value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const resumeDocuments = pgTable('resume_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  versionLabel: text('version_label').notNull().default('Current'),
  fileId: uuid('file_id')
    .references(() => storedFiles.id)
    .notNull(),
  originalFilename: text('original_filename').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  status: text('status').notNull().default('draft'), // 'draft' | 'published' | 'archived'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  publishedAt: timestamp('published_at'),
});

export const contactMessages = pgTable('contact_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  company: text('company').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
