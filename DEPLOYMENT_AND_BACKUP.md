# Deployment & Local Setup — Tapas Portfolio (Angular + Backend)

This repository uses a clean two-folder architecture with **no React** anywhere:

```
/
├── angular-frontend/   # Angular 19 frontend (public portfolio + /admin CMS)
├── backend/            # Consolidated Express + TypeScript API (MongoDB Atlas + GridFS / PostgreSQL fallback)
├── server.ts           # Root launcher serving backend API + built Angular app on port 3000
└── package.json        # Root scripts for building and running both apps
```

## Local Development (VS Code)

1. Configure environment variables in the single root-level `.env` file (uncomment values as needed; wrap `MONGODB_URI` in quotes if your password contains `#`):
   ```env
   MONGODB_URI="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/"
   MONGODB_DB_NAME=tapas_portfolio
   ADMIN_EMAIL=tapas.ghosh4154@gmail.com
   ADMIN_USERNAME=
   ADMIN_PASSWORD=
   ```
2. Install dependencies:
   ```bash
   cd backend && npm install
   cd ../angular-frontend && npm install
   ```
3. Run both servers (two terminals):
   - Terminal 1 (API on port 3000): `cd backend && npm run dev`
   - Terminal 2 (Angular on port 4200): `cd angular-frontend && npm start`
4. Optional Google Sign-In in Angular: populate public Firebase web client values in `angular-frontend/src/environments/environment.ts` from `firebase-applet-config.json` and authorize `localhost` in Firebase Authentication.

## Single-Server Production Run

```bash
npm run build   # Builds Angular into angular-frontend/dist/tapas-portfolio/browser
npm start       # Serves API + Angular together on http://localhost:3000
```

## Backups & Security

- Back up MongoDB Atlas using automated snapshots (or `mongodump`), including the `stored_files.files` and `stored_files.chunks` GridFS collections.
- Never commit `.env` or put real credentials in `.env.example`.
- Rotate any database password immediately if it was ever pasted in plain text or shared externally.
