const jwt = require('jsonwebtoken');
const { WebSocket, WebSocketServer } = require('ws');
const { corsOrigins, jwtSecret } = require('../config/env');
const { store } = require('../data/store');
const { isActiveUser } = require('../middleware/auth');

let webSocketServer;

function attachChatRealtime(server) {
  webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', (request, socket, head) => {
    let pathname;
    try {
      pathname = new URL(request.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws/chat') {
      socket.destroy();
      return;
    }
    if (request.headers.origin && !corsOrigins.includes(request.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit('connection', client, request);
    });
  });

  webSocketServer.on('connection', (client) => {
    let authenticated = false;
    const authTimeout = setTimeout(() => client.close(4401, 'Authentication required.'), 5000);

    client.on('message', (data, isBinary) => {
      if (authenticated || isBinary) {
        client.close(1008, 'Only one authentication message is accepted.');
        return;
      }

      let payload;
      try {
        payload = JSON.parse(data.toString());
      } catch {
        client.close(1007, 'Invalid authentication message.');
        return;
      }

      if (payload.type !== 'authenticate' || typeof payload.token !== 'string') {
        client.close(4401, 'Authentication required.');
        return;
      }

      let decoded;
      try {
        decoded = jwt.verify(payload.token, jwtSecret);
      } catch {
        client.close(4401, 'Invalid session.');
        return;
      }

      const user = store.users.find((item) => item.id === decoded.userId);
      if (!user || !isActiveUser(user)) {
        client.close(4401, 'Session is no longer active.');
        return;
      }

      authenticated = true;
      client.userId = user.id;
      clearTimeout(authTimeout);
      client.send(JSON.stringify({ type: 'authenticated' }));
    });

    client.on('close', () => clearTimeout(authTimeout));
    client.on('error', (error) => console.error('Chat WebSocket error:', error.message));
  });

  webSocketServer.on('error', (error) => console.error('Chat WebSocket server error:', error.message));
  return webSocketServer;
}

function sendChatEvent(userId, event) {
  if (!webSocketServer) return;
  const payload = JSON.stringify(event);
  for (const client of webSocketServer.clients) {
    if (client.userId !== userId || client.readyState !== WebSocket.OPEN) continue;
    client.send(payload, (error) => {
      if (error) console.error('Chat WebSocket delivery failed:', error.message);
    });
  }
}

module.exports = { attachChatRealtime, sendChatEvent };
