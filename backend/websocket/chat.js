import { WebSocket, WebSocketServer } from 'ws';
import { createMessage } from '../services/messageService.js';
import { isMember } from '../services/matchService.js';
import { readToken } from '../utils/token.js';

export function attachChatServer(server) {
  const users = new Map();
  const chatServer = new WebSocketServer({ server, path: '/ws' });

  chatServer.on('connection', (socket) => {
    socket.isAlive = true;

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('message', async (rawMessage) => {
      await handleSocketMessage(socket, rawMessage, users);
    });

    socket.on('close', () => {
      users.delete(socket);
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of chatServer.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }

      socket.isAlive = false;
      socket.ping();
    }
  }, 30000);

  chatServer.on('close', () => {
    clearInterval(heartbeat);
  });

  return chatServer;
}

async function handleSocketMessage(socket, rawMessage, users) {
  try {
    const data = JSON.parse(rawMessage.toString());

    if (data.type === 'authenticate') {
      authenticate(socket, data.token, users);
      return;
    }

    if (data.type === 'message') {
      await sendMessage(socket, data, users);
    }
  } catch {
    send(socket, { type: 'error', message: 'Invalid message.' });
  }
}

function authenticate(socket, token, users) {
  const payload = readToken(token);
  users.set(socket, String(payload.sub));
  send(socket, { type: 'ready' });
}

async function sendMessage(socket, data, users) {
  const userId = users.get(socket);

  if (!userId) {
    send(socket, { type: 'error', message: 'Authentication required.' });
    return;
  }

  const { match, message } = await createMessage(
    userId,
    data.matchId,
    data.content,
  );
  const payload = { type: 'message', message };

  for (const [client, clientUserId] of users) {
    const canReceive = isMember(match, clientUserId);
    const isOpen = client.readyState === WebSocket.OPEN;

    if (canReceive && isOpen) {
      send(client, payload);
    }
  }
}

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}
