import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the single root-level .env (does not override runtime Secrets injected by hosting)
dotenv.config({ path: path.resolve(__dirname, '.env') });

const { createApiApp } = await import('./backend/src/app.js');

const app = createApiApp();
const PORT = Number(process.env['PORT']) || 3000;
const angularDistPath = path.resolve(__dirname, 'angular-frontend/dist/tapas-portfolio/browser');

if (fs.existsSync(angularDistPath)) {
  app.use(express.static(angularDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(angularDistPath, 'index.html'));
  });
} else {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res
      .status(503)
      .type('text/plain')
      .send('Angular frontend build not found. Run "npm run build" first.');
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const dbMode = process.env['MONGODB_URI']?.trim() ? 'MongoDB Atlas' : 'PostgreSQL';
  console.log(`Portfolio server listening on http://0.0.0.0:${PORT} (Frontend: Angular, DB: ${dbMode})`);
});
