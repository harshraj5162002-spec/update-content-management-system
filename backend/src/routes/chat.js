const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const { store } = require('../data/store');
const { saveRecord } = require('../data/persistence');
const { requireAuth, isActiveUser } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');
const { serializePublicUser } = require('../services/articleSerialization');
const { sendChatEvent } = require('../services/chatRealtime');

const router = express.Router();
const messageRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many messages. Please wait a minute and try again.' },
});

function findActiveMember(id) {
  const member = store.users.find((user) => user.id === id);
  return member && isActiveUser(member) ? member : null;
}

function getConversationMessages(userId, memberId) {
  return store.chatMessages
    .filter((message) =>
      (message.senderId === userId && message.recipientId === memberId) ||
      (message.senderId === memberId && message.recipientId === userId)
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

router.get('/conversations', requireAuth, (req, res) => {
  const conversations = new Map();
  for (const message of store.chatMessages) {
    const memberId = message.senderId === req.user.id ? message.recipientId : message.senderId;
    if (memberId === req.user.id || !findActiveMember(memberId)) continue;
    const existing = conversations.get(memberId);
    if (!existing || new Date(message.createdAt) > new Date(existing.lastMessage.createdAt)) {
      conversations.set(memberId, { lastMessage: message, unreadCount: existing?.unreadCount || 0 });
    }
    if (message.recipientId === req.user.id && !message.readAt) {
      const current = conversations.get(memberId);
      if (current) current.unreadCount += 1;
    }
  }

  const items = [...conversations.entries()]
    .map(([memberId, conversation]) => ({
      member: serializePublicUser(findActiveMember(memberId)),
      lastMessage: conversation.lastMessage,
      unreadCount: conversation.unreadCount,
    }))
    .sort((a, b) => new Date(b.lastMessage.createdAt).getTime() - new Date(a.lastMessage.createdAt).getTime());
  res.json({ items });
});

router.get('/:memberId/messages', requireAuth, asyncHandler(async (req, res) => {
  if (req.params.memberId === req.user.id) return res.status(400).json({ message: 'You cannot open a chat with yourself.' });
  if (!findActiveMember(req.params.memberId)) return res.status(404).json({ message: 'Member not found.' });

  const messages = getConversationMessages(req.user.id, req.params.memberId).slice(-100);
  const unreadMessages = messages.filter((message) =>
    message.senderId === req.params.memberId &&
    message.recipientId === req.user.id &&
    !message.readAt
  );
  const readAt = new Date().toISOString();
  for (const message of unreadMessages) {
    message.readAt = readAt;
    await saveRecord('chatMessages', message);
  }

  res.json({ items: messages });
}));

router.post('/:memberId/messages', requireAuth, messageRateLimit, [
  body('message').isString().trim().isLength({ min: 1, max: 2000 }),
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Enter a message between 1 and 2000 characters.' });
  if (req.params.memberId === req.user.id) return res.status(400).json({ message: 'You cannot message yourself.' });
  if (!findActiveMember(req.params.memberId)) return res.status(404).json({ message: 'Member not found.' });

  const message = {
    id: `chat-${crypto.randomUUID()}`,
    senderId: req.user.id,
    recipientId: req.params.memberId,
    body: req.body.message,
    createdAt: new Date().toISOString(),
    readAt: null,
  };
  await saveRecord('chatMessages', message);
  store.chatMessages.push(message);

  const event = { type: 'message', message };
  sendChatEvent(message.senderId, event);
  sendChatEvent(message.recipientId, event);
  res.status(201).json({ message });
}));

module.exports = router;
