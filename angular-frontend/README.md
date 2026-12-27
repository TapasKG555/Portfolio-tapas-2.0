# Tapas Kumar Ghosh Portfolio — Angular Frontend

This is the **Angular 19** frontend for the Tapas Kumar Ghosh portfolio & `/admin` CMS, paired with the consolidated Express API inside `../backend/`.

## Local Development (VS Code)

1. Configure and start the backend API (port 3000):
   ```bash
   cd ../backend
   npm install
   # Edit the root .env file with your MONGODB_URI (and optional ADMIN_USERNAME / ADMIN_PASSWORD)
   npm run dev
   ```
2. Install Angular dependencies and start the dev server (port 4200):
   ```bash
   cd ../angular-frontend
   npm install
   npm start
   ```
   Open `http://localhost:4200`. Requests to `/api/*` automatically proxy to `http://localhost:3000`.

## Assets & Storage

All static editorial images live in `angular-frontend/public/assets/images/` and are served at `/assets/images/*`. Custom hero images, thumbnails, PDFs, and Excel/CSV documents are stored in **MongoDB Atlas GridFS** (or PostgreSQL fallback) and served via `/api/files/public/*`.

## Features Included

- **Public Portfolio** (`/`, `/portfolio`, `/projects`, `/about`, `/contact`) with PDF/spreadsheet preview and download
- **Portfolio | Admin View Toggle** (automatically hidden on generated share links)
- **Private `/admin` CMS** with Google Sign-In or Username/Password login, document & spreadsheet uploads, resume versions, project management, live website preview, shareable access links, and security settings
