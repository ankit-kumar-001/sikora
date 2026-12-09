import 'dotenv/config';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { WebSocket } from 'ws';

const { Client } = pg;
const rootDirectory = new URL('../../', import.meta.url);

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

function waitForMessage(socket, expectedType, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for WebSocket message: ${expectedType}`));
    }, timeout);

    function onMessage(rawMessage) {
      const message = JSON.parse(rawMessage.toString());
      if (message.type !== expectedType) {
        return;
      }

      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    }

    socket.on('message', onMessage);
  });
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });
}

async function startMatchingService() {
  const portFinder = createServer();
  const port = await listen(portFinder);
  await closeServer(portFinder);

  const virtualEnvironmentPython = fileURLToPath(
    new URL('.venv/bin/python', rootDirectory),
  );
  let python = process.env.PYTHON || 'python3';

  try {
    await access(virtualEnvironmentPython);
    python = virtualEnvironmentPython;
  } catch {
    // Use python3 when a local virtual environment has not been created.
  }

  const matchingDirectory = fileURLToPath(
    new URL('skill-matching-fastapi', rootDirectory),
  );
  const child = spawn(python, [
    '-m',
    'uvicorn',
    'app.main:app',
    '--app-dir',
    matchingDirectory,
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let errors = '';
  child.stderr.on('data', (chunk) => {
    errors += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Python matching service failed to start:\n${errors}`);
    }

    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) {
        return { child, url };
      }
    } catch {
      // Uvicorn is still starting.
    }

    await delay(100);
  }

  child.kill('SIGTERM');
  throw new Error(`Python matching service did not become ready:\n${errors}`);
}

async function stopMatchingService(child) {
  if (child.exitCode !== null) {
    return;
  }

  child.kill('SIGTERM');
  await Promise.race([
    once(child, 'exit'),
    delay(3000, undefined, { ref: false }).then(() => child.kill('SIGKILL')),
  ]);
}

test('all required Sikora functionality works together', async () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  assert.ok(originalDatabaseUrl, 'DATABASE_URL must be set in backend/.env');

  const schemaName = `sikora_test_${process.pid}_${Date.now()}`;
  const databaseAdmin = new Client({ connectionString: originalDatabaseUrl });
  let databaseConnected = false;
  let matchingService;
  let applicationServer;
  let chatServer;
  let pool;
  const sockets = [];

  try {
    await databaseAdmin.connect();
    databaseConnected = true;
    matchingService = await startMatchingService();
    await databaseAdmin.query(`CREATE SCHEMA ${schemaName}`);

    const testDatabaseUrl = new URL(originalDatabaseUrl);
    testDatabaseUrl.searchParams.set('options', `-c search_path=${schemaName}`);
    process.env.DATABASE_URL = testDatabaseUrl.toString();
    process.env.JWT_SECRET = 'integration-test-secret';
    process.env.MATCHING_API_URL = matchingService.url;
    process.env.NODE_ENV = 'test';

    const schemaSql = await readFile(new URL('backend/db/schema.sql', rootDirectory), 'utf8');
    const schemaClient = new Client({ connectionString: process.env.DATABASE_URL });
    await schemaClient.connect();
    await schemaClient.query(schemaSql);
    await schemaClient.end();

    const { app } = await import('../app.js');
    const poolModule = await import('../db/pool.js');
    const chatModule = await import('../websocket/chat.js');
    pool = poolModule.pool;

    applicationServer = createServer(app);
    chatServer = chatModule.attachChatServer(applicationServer);
    const applicationPort = await listen(applicationServer);
    const baseUrl = `http://127.0.0.1:${applicationPort}`;
    const socketUrl = `ws://127.0.0.1:${applicationPort}/ws`;

    async function request(path, options = {}) {
      const headers = { ...options.headers };
      if (options.body) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      const body = text ? JSON.parse(text) : null;
      return { response, body };
    }

    function authenticated(token, options = {}) {
      return {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${token}` },
      };
    }

    const health = await request('/api/health');
    assert.equal(health.response.status, 200);
    assert.deepEqual(health.body, { status: 'ok' });

    const homepage = await fetch(baseUrl);
    const homepageHtml = await homepage.text();
    assert.equal(homepage.status, 200);
    assert.match(homepageHtml, /<title>Sikora/);
    assert.doesNotMatch(homepageHtml, /react(?:\.development|\.production|\.min)?\.js/i);
    assert.equal((await fetch(`${baseUrl}/styles.css`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/app.js`)).status, 200);

    const missingApi = await request('/api/not-a-route');
    assert.equal(missingApi.response.status, 401);

    const unauthenticated = await request('/api/profile');
    assert.equal(unauthenticated.response.status, 401);

    const invalidSignup = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'A', email: 'wrong', password: 'short' },
    });
    assert.equal(invalidSignup.response.status, 400);

    async function signup(name, email, skills = []) {
      const result = await request('/api/auth/signup', {
        method: 'POST',
        body: {
          name,
          email,
          password: 'password123',
          bio: `${name} profile`,
          skills,
        },
      });
      assert.equal(result.response.status, 201);
      assert.ok(result.body.token);
      assert.equal(result.body.user.passwordHash, undefined);
      return result.body;
    }

    const alice = await signup('Alice', 'ALICE@example.com', [
      { name: 'JavaScript', type: 'teach', level: 'advanced' },
      { name: 'Spanish', type: 'learn', level: 'beginner' },
    ]);
    const bob = await signup('Bob', 'bob@example.com', [
      { name: 'Spanish', type: 'teach', level: 'advanced' },
      { name: 'JavaScript', type: 'learn', level: 'beginner' },
    ]);
    const charlie = await signup('Charlie', 'charlie@example.com');

    const duplicate = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Alice Again', email: 'alice@example.com', password: 'password123' },
    });
    assert.equal(duplicate.response.status, 409);

    const badLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'incorrect' },
    });
    assert.equal(badLogin.response.status, 401);

    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ALICE@example.com', password: 'password123' },
    });
    assert.equal(login.response.status, 200);
    assert.equal(login.body.user.email, 'alice@example.com');

    const authenticatedMissingApi = await request(
      '/api/not-a-route',
      authenticated(alice.token),
    );
    assert.equal(authenticatedMissingApi.response.status, 404);
    assert.equal(authenticatedMissingApi.body.message, 'API endpoint not found.');

    const profile = await request('/api/profile', authenticated(alice.token));
    assert.equal(profile.response.status, 200);
    assert.equal(profile.body.user.name, 'Alice');
    assert.equal(profile.body.skills.length, 2);

    const updatedProfile = await request('/api/profile', authenticated(alice.token, {
      method: 'PATCH',
      body: { name: '  Alice Smith  ', bio: '  Updated profile  ' },
    }));
    assert.equal(updatedProfile.response.status, 200);
    assert.equal(updatedProfile.body.user.name, 'Alice Smith');
    assert.equal(updatedProfile.body.user.bio, 'Updated profile');

    const invalidProfile = await request('/api/profile', authenticated(alice.token, {
      method: 'PATCH',
      body: { name: 'A' },
    }));
    assert.equal(invalidProfile.response.status, 400);

    const publicProfile = await request(
      `/api/profile/${alice.user.id}`,
      authenticated(bob.token),
    );
    assert.equal(publicProfile.response.status, 200);
    assert.equal(publicProfile.body.passwordHash, undefined);

    const catalog = await request('/api/all-skills');
    assert.equal(catalog.response.status, 200);
    assert.ok(catalog.body.some((skill) => skill.name === 'Python'));

    const addedSkill = await request('/api/skills', authenticated(alice.token, {
      method: 'POST',
      body: { name: 'pottery', type: 'teach', level: 'beginner' },
    }));
    assert.equal(addedSkill.response.status, 201);
    const pottery = addedSkill.body.skills.find((skill) => skill.name === 'Pottery');
    assert.ok(pottery);

    await request('/api/skills', authenticated(alice.token, {
      method: 'POST',
      body: { name: 'pottery', type: 'teach', level: 'beginner' },
    }));
    const skillsAfterDuplicate = await request('/api/skills', authenticated(alice.token));
    assert.equal(skillsAfterDuplicate.body.teach.filter((skill) => skill.name === 'Pottery').length, 1);

    const teachers = await request('/api/teachers?skill=Spanish', authenticated(alice.token));
    assert.equal(teachers.response.status, 200);
    assert.deepEqual(teachers.body.map((teacher) => teacher.name), ['Bob']);

    const bestMatches = await request('/api/best-matches?limit=1', authenticated(alice.token));
    assert.equal(bestMatches.response.status, 200);
    assert.equal(bestMatches.body.matches.length, 1);
    assert.equal(bestMatches.body.matches[0].name, 'Bob');

    const invalidMatch = await request('/api/matches', authenticated(alice.token, {
      method: 'POST',
      body: { userId: alice.user.id },
    }));
    assert.equal(invalidMatch.response.status, 400);

    const createdMatch = await request('/api/matches', authenticated(alice.token, {
      method: 'POST',
      body: { userId: bob.user.id },
    }));
    assert.equal(createdMatch.response.status, 201);
    assert.equal(createdMatch.body.created, true);
    const matchId = createdMatch.body.matchId;

    const repeatedMatch = await request('/api/matches', authenticated(bob.token, {
      method: 'POST',
      body: { userId: alice.user.id },
    }));
    assert.equal(repeatedMatch.response.status, 200);
    assert.equal(repeatedMatch.body.matchId, matchId);
    assert.equal(repeatedMatch.body.created, false);

    const aliceMatches = await request('/api/matches', authenticated(alice.token));
    assert.equal(aliceMatches.body.length, 1);
    assert.equal(aliceMatches.body[0].name, 'Bob');

    const forbiddenMessages = await request(
      `/api/messages/${matchId}`,
      authenticated(charlie.token),
    );
    assert.equal(forbiddenMessages.response.status, 403);

    const invalidFeedback = await request(
      `/api/matches/${matchId}/feedback`,
      authenticated(alice.token, { method: 'POST', body: { score: 6 } }),
    );
    assert.equal(invalidFeedback.response.status, 400);

    const forbiddenFeedback = await request(
      `/api/matches/${matchId}/feedback`,
      authenticated(charlie.token, { method: 'POST', body: { score: 5 } }),
    );
    assert.equal(forbiddenFeedback.response.status, 403);

    const savedFeedback = await request(
      `/api/matches/${matchId}/feedback`,
      authenticated(alice.token, {
        method: 'POST',
        body: { score: 5, comment: 'Helpful exchange' },
      }),
    );
    assert.equal(savedFeedback.response.status, 200);

    const unauthenticatedSocket = await openSocket(socketUrl);
    sockets.push(unauthenticatedSocket);
    const socketAuthError = waitForMessage(unauthenticatedSocket, 'error');
    unauthenticatedSocket.send(JSON.stringify({
      type: 'message',
      matchId,
      content: 'Should not be accepted',
    }));
    assert.equal((await socketAuthError).message, 'Authentication required.');

    const aliceSocket = await openSocket(socketUrl);
    const bobSocket = await openSocket(socketUrl);
    sockets.push(aliceSocket, bobSocket);

    const aliceReady = waitForMessage(aliceSocket, 'ready');
    aliceSocket.send(JSON.stringify({ type: 'authenticate', token: alice.token }));
    await aliceReady;
    const bobReady = waitForMessage(bobSocket, 'ready');
    bobSocket.send(JSON.stringify({ type: 'authenticate', token: bob.token }));
    await bobReady;

    const aliceReceived = waitForMessage(aliceSocket, 'message');
    const bobReceived = waitForMessage(bobSocket, 'message');
    aliceSocket.send(JSON.stringify({
      type: 'message',
      matchId,
      content: ' PostgreSQL WebSocket message ',
    }));

    const [aliceMessage, bobMessage] = await Promise.all([aliceReceived, bobReceived]);
    assert.equal(aliceMessage.message.content, 'PostgreSQL WebSocket message');
    assert.equal(bobMessage.message.id, aliceMessage.message.id);

    const invalidSocketMessage = waitForMessage(aliceSocket, 'error');
    aliceSocket.send('{invalid json');
    assert.equal((await invalidSocketMessage).message, 'Invalid message.');

    const messageHistory = await request(
      `/api/messages/${matchId}`,
      authenticated(bob.token),
    );
    assert.equal(messageHistory.response.status, 200);
    assert.equal(messageHistory.body.length, 1);
    assert.equal(messageHistory.body[0].content, 'PostgreSQL WebSocket message');

    const wrongPassword = await request('/api/profile/change-password', authenticated(alice.token, {
      method: 'POST',
      body: { oldPassword: 'wrong', newPassword: 'newpassword123' },
    }));
    assert.equal(wrongPassword.response.status, 400);

    const changedPassword = await request('/api/profile/change-password', authenticated(alice.token, {
      method: 'POST',
      body: { oldPassword: 'password123', newPassword: 'newpassword123' },
    }));
    assert.equal(changedPassword.response.status, 200);

    const oldPasswordLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'password123' },
    });
    assert.equal(oldPasswordLogin.response.status, 401);

    const newPasswordLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'newpassword123' },
    });
    assert.equal(newPasswordLogin.response.status, 200);

    const deletedSkill = await request(
      `/api/skills/${pottery.skillId}?type=teach`,
      authenticated(alice.token, { method: 'DELETE' }),
    );
    assert.equal(deletedSkill.response.status, 204);

    const missingSkill = await request(
      `/api/skills/${pottery.skillId}?type=teach`,
      authenticated(alice.token, { method: 'DELETE' }),
    );
    assert.equal(missingSkill.response.status, 404);

    const databaseChecks = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM users) AS users,
         (SELECT COUNT(*)::int FROM matches) AS matches,
         (SELECT COUNT(*)::int FROM messages) AS messages,
         (SELECT COUNT(*)::int FROM feedback) AS feedback,
         (SELECT password_hash FROM users WHERE email = 'alice@example.com') AS password_hash`,
    );
    assert.deepEqual(
      {
        users: databaseChecks.rows[0].users,
        matches: databaseChecks.rows[0].matches,
        messages: databaseChecks.rows[0].messages,
        feedback: databaseChecks.rows[0].feedback,
      },
      { users: 3, matches: 1, messages: 1, feedback: 1 },
    );
    assert.doesNotMatch(databaseChecks.rows[0].password_hash, /newpassword123/);
  } finally {
    for (const socket of sockets) {
      socket.close();
    }

    if (chatServer) {
      chatServer.close();
    }
    if (applicationServer?.listening) {
      await closeServer(applicationServer);
    }
    if (pool) {
      await pool.end();
    }

    if (matchingService) {
      await stopMatchingService(matchingService.child);
    }
    if (databaseConnected) {
      await databaseAdmin.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      await databaseAdmin.end();
    }
    process.env.DATABASE_URL = originalDatabaseUrl;
  }
});
