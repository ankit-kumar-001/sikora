import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { handleError, notFound } from './middleware/errors.js';
import apiRoutes from './routes/index.js';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const frontendDirectory = resolve(currentDirectory, '../sikora-frontend');

export const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL || true }));
app.use(express.json({ limit: '100kb' }));
app.use('/api', apiRoutes);
app.use('/api', notFound);
app.use(express.static(frontendDirectory));

app.get(/.*/, (req, res) => {
  res.sendFile(resolve(frontendDirectory, 'index.html'));
});

app.use(handleError);
