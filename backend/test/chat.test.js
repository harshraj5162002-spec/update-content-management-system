const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const WebSocket = require('ws');
const { store } = require('../src/data/store');
const { signToken } = require('../src/middleware/auth');
const communityRoutes = require('../src/routes/community');
const chatRoutes = require('../src/routes/chat');
const { attachChatRealtime } = require('../src/services/chatRealtime');

async function withChatServer(run) {
  const originalChatMessages = structuredClone(store.chatMessages);
  store.chatMessages = [];
  const app = express();
  app.use(express.json());
  app.use('/api/chat', chatRoutes);
  app.use('/api', communityRoutes);
  const server = http.createServer(app);
  attachChatRealtime(server);
  server.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const sockets = [];

  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, payload: await response.json() };
  }

  const tokens = {
    admin: signToken(store.users.find((user) => user.id === 'u-admin')),
    author: signToken(store.users.find((user) => user.id === 'u-author')),
    reader: signToken(store.users.find((user) => user.id === 'u-reader')),
  };

  try {
    await run({ request, tokens, baseUrl, sockets });
  } finally {
    for (const socket of sockets) socket.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    store.chatMessages = originalChatMessages;
  }
}

function connectAuthenticatedSocket(baseUrl, token, sockets) {
  const url = `${baseUrl.replace(/^http/, 'ws').replace(/\/api$/, '')}/ws/chat`;
  const socket = new WebSocket(url);
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('WebSocket authentication timed out.')), 5000);
    socket.once('error', reject);
    socket.once('open', () => socket.send(JSON.stringify({ type: 'authenticate', token })));
    socket.on('message', (data) => {
      const event = JSON.parse(data.toString());
      if (event.type !== 'authenticated') return;
      clearTimeout(timeout);
      resolve(socket);
    });
  });
}

function waitForSocketMessage(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Live chat message was not delivered.')), 5000);
    socket.once('message', (data) => {
      clearTimeout(timeout);
      resolve(JSON.parse(data.toString()));
    });
  });
}

test('member profiles require sign-in and direct messages persist and arrive in real time', async () => {
  await withChatServer(async ({ request, tokens, baseUrl, sockets }) => {
    assert.equal((await request('/members')).status, 401);
    const directory = await request('/members', { token: tokens.reader });
    assert.equal(directory.status, 200);
    assert.ok(directory.payload.items.some((item) => item.member.id === 'u-reader'));
    assert.equal('email' in directory.payload.items[0].member, false);

    const profile = await request('/members/u-author', { token: tokens.reader });
    assert.equal(profile.status, 200);
    assert.equal(profile.payload.member.name, 'Liam Chen');
    assert.ok(profile.payload.articles.length > 0);
    assert.equal('email' in profile.payload.member, false);
    assert.equal((await request('/members/u-author')).status, 401);

    const authorSocket = await connectAuthenticatedSocket(baseUrl, tokens.author, sockets);
    const received = waitForSocketMessage(authorSocket);
    const sent = await request('/chat/u-author/messages', {
      method: 'POST',
      token: tokens.reader,
      body: { message: '  Hello from a member profile.  ' },
    });
    assert.equal(sent.status, 201);
    assert.equal(sent.payload.message.body, 'Hello from a member profile.');
    assert.equal((await received).message.id, sent.payload.message.id);

    const authorInbox = await request('/chat/conversations', { token: tokens.author });
    assert.equal(authorInbox.payload.items[0].unreadCount, 1);
    const conversation = await request('/chat/u-reader/messages', { token: tokens.author });
    assert.equal(conversation.payload.items.length, 1);
    assert.ok(conversation.payload.items[0].readAt);

    const emptyMessage = await request('/chat/u-author/messages', {
      method: 'POST',
      token: tokens.reader,
      body: { message: '  ' },
    });
    assert.equal(emptyMessage.status, 400);
    const selfMessage = await request('/chat/u-reader/messages', {
      method: 'POST',
      token: tokens.reader,
      body: { message: 'Not allowed.' },
    });
    assert.equal(selfMessage.status, 400);
    assert.equal((await request('/chat/conversations')).status, 401);
  });
});
