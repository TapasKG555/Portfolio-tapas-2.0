# Tapas Portfolio — Backend API

Standalone Express + TypeScript backend supporting **MongoDB Atlas + GridFS** (primary when `MONGODB_URI` is set) and **PostgreSQL** (fallback when `MONGODB_URI` is empty).

## Structure

```
backend/
├── .env.example          # Template listing all supported variables (active file lives at ../.env)
├── package.json          # Standalone backend dependencies & scripts
├── tsconfig.json         # Standalone TypeScript config
└── src/
    ├── app.ts            # Express app with all /api/* routes & middleware
    ├── server.ts         # Standalone HTTP server entry point (port 3000)
    ├── db/               # MongoDB Atlas + GridFS and PostgreSQL repositories
    ├── lib/              # Session tokens, upload validation, Firebase Admin
    ├── middleware/       # Admin auth guard
    └── shared/           # Shared types, schemas, and helpers
```

## Run Locally with `angular-frontend/`

1. Install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Edit the root-level `.env` file (`../.env`) and uncomment/set your MongoDB Atlas URI (wrap in quotes if your password contains `#`):
   ```env
   MONGODB_URI="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/"
   MONGODB_DB_NAME=tapas_portfolio
   ```
3. Optional: set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in the root `.env` file for local `/admin` login without Google Sign-In.
4. Start the API server on port 3000:
   ```bash
   npm run dev
   ```
   Confirm the terminal prints:
   `Portfolio API server listening on http://localhost:3000 (DB: MongoDB Atlas)`
5. In a second terminal, start Angular:
   ```bash
   cd ../angular-frontend
   npm start
   ```
   Angular proxies `/api` requests to `http://localhost:3000` automatically.

## Notes

- For MongoDB Atlas: allow your current IP under **Network Access**, and confirm your database user has **Read and write to any database** permissions.
- Never copy real credentials into `.env.example` or commit `.env` to Git.
- If you run Angular from another origin without the proxy, set `CORS_ORIGIN=http://localhost:4200` in the root `.env` file.
