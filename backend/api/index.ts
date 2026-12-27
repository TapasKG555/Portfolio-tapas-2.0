import path from 'path';
import dotenv from 'dotenv';

dotenv.config({
  path: path.resolve(process.cwd(), '../.env'),
});

const { createApiApp } = await import('../src/app.ts');

const app = createApiApp();

export default app;
