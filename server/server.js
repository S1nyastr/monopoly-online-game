// ===================================================
// 1. ENV ПЕРВЫМ
// ===================================================
require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

const { mongoURI, port: configPort } = require('./config');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const gameSocket = require('./sockets/gameSocket');

// ===================================================
// CONFIG
// ===================================================
const PORT = configPort || process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// ===================================================
// MIDDLEWARE
// ===================================================
app.use(cors());
app.use(express.json());

// ===================================================
// ✅ СТАТИКА FRONTEND
// ===================================================
app.use(express.static(path.join(__dirname, '../client')));

// ===================================================
// ✅ СТАТИКА АВАТАРОК
// ===================================================
app.use(
  '/uploads',
  express.static(path.join(__dirname, '../client/uploads'))
);

// ===================================================
// ROUTES
// ===================================================
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);

// ===================================================
// SOCKET.IO
// ===================================================
let onlineCount = 0;
const chatMessages = [];

io.on('connection', (socket) => {
  onlineCount++;
  console.log(`Пользователь подключился. Онлайн: ${onlineCount}`);
  io.emit('onlineUpdate', onlineCount);

  // Отправляем историю сообщений
  socket.emit('chatHistory', chatMessages);

  // Чат — исправлено: ожидаем объект { text, username }
socket.on('chatMessage', (msg) => {
  if (!msg || !msg.text || !msg.text.trim()) return;

  const messageObj = {
    userId: msg.userId || null,
    username: msg.username || 'Гость',
    avatar: msg.avatar || '/uploads/avatars/default.png',
    text: msg.text.trim(),
    time: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    })
  };

  chatMessages.push(messageObj);

  if (chatMessages.length > 100) {
    chatMessages.shift();
  }

  io.emit('chatMessage', messageObj);
});

  socket.on('disconnect', () => {
    onlineCount = Math.max(0, onlineCount - 1);
    console.log(`Пользователь отключился. Онлайн: ${onlineCount}`);
    io.emit('onlineUpdate', onlineCount);
  });
});

// дополнительные сокеты
gameSocket(io);

// ===================================================
// DATABASE
// ===================================================
mongoose.connect(mongoURI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });

// ===================================================
// START SERVER
// ===================================================
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Open in browser: http://localhost:${PORT}`);
});