import 'dotenv/config';
import { createServer } from 'node:http';
import { app } from './app.js';
import { pool } from './db/pool.js';
import { attachChatServer } from './websocket/chat.js';

const port = Number(process.env.PORT || 4000);
const server = createServer(app);

const chatServer = attachChatServer(server);

if (process.env.NODE_ENV !== 'test') {
  server.listen(port, '0.0.0.0', () => {
    console.log(`Sikora is running at http://localhost:${port}`);
  });
}

server.on('error', (error) => {
  console.error(`Unable to start Sikora: ${error.message}`);
  process.exit(1);
});

async function shutdown() {
  chatServer.close();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export { server };
