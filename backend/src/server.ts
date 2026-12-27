import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the single root-level .env before importing database/auth modules
// (does not override already-set platform/runtime environment variables)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const { createApiApp } = await import('./app.ts');

const app = createApiApp();
const PORT = Number(process.env['PORT']) || 3000;

app.listen(PORT, '0.0.0.0', () => {
  const dbMode = process.env['MONGODB_URI']?.trim() ? 'MongoDB Atlas' : 'PostgreSQL';
  console.log(`Portfolio API server listening on http://localhost:${PORT} (DB: ${dbMode})`);
});
