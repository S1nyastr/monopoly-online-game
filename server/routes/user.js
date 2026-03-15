const express = require('express');
const multer = require('multer');
const path = require('path');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret } = require('../config');

const router = express.Router();

/* ===================================================
   MULTER ДЛЯ АВАТАРОК
=================================================== */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '../../client/uploads/avatars'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const filetypes = /jpeg|jpg|png/;
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = filetypes.test(file.mimetype);

    if (extname && mimetype) return cb(null, true);
    cb(new Error('Только изображения JPG/PNG'));
  }
});

/* ===================================================
   JWT MIDDLEWARE
=================================================== */
const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Нет доступа' });
  }

  try {
    const decoded = jwt.verify(token, jwtSecret);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({ error: 'Пользователь не найден' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Недействительный токен' });
  }
};

function buildProfileResponse(userDoc) {
  return {
    id: userDoc._id.toString(),
    username: userDoc.username,
    email: userDoc.email,
    avatar: userDoc.avatar || '/uploads/avatars/default.png',
    avatarUrl: userDoc.avatar || '/uploads/avatars/default.png',
    role: userDoc.role,
    createdAt: userDoc.createdAt,

    level: Number(userDoc.level || 1),
    exp: Number(userDoc.exp || 0),
    currentLevelExp: Number(userDoc.currentLevelExp || userDoc.exp || 0),
    expToNextLevel: Number(userDoc.expToNextLevel || 100),

    gamesPlayed: Number(userDoc.gamesPlayed || 0),
    games: Number(userDoc.gamesPlayed || 0),
    wins: Number(userDoc.wins || 0),
    losses: Number(userDoc.losses || 0)
  };
}

/* ===================================================
   МОЙ ПРОФИЛЬ
=================================================== */
router.get('/me', authMiddleware, async (req, res) => {
  try {
    return res.json({
      user: buildProfileResponse(req.user)
    });
  } catch (err) {
    console.error('Ошибка получения своего профиля:', err);
    return res.status(500).json({ error: 'Ошибка сервера' });
  }
});

/* ===================================================
   ПОЛУЧЕНИЕ ПРОФИЛЯ ПО ID
=================================================== */
router.get('/profile/:id', authMiddleware, async (req, res) => {
  try {
    const profileUser = await User.findById(req.params.id).select('-password');

    if (!profileUser) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    return res.json({
      user: buildProfileResponse(profileUser)
    });
  } catch (err) {
    console.error('Ошибка получения профиля:', err);
    return res.status(500).json({ error: 'Ошибка сервера' });
  }
});

/* ===================================================
   ОБНОВЛЕНИЕ ПРОФИЛЯ
=================================================== */
router.put('/update', authMiddleware, upload.single('avatar'), async (req, res) => {
  try {
    const currentUser = await User.findById(req.user._id).select('+password');

    if (!currentUser) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    const nextUsername = (req.body.username || '').trim();
    const nextEmail = (req.body.email || '').trim().toLowerCase();
    const nextPassword = (req.body.password || '').trim();

    if (nextUsername) {
      if (nextUsername.length < 3) {
        return res.status(400).json({ error: 'Никнейм должен быть не короче 3 символов' });
      }

      if (nextUsername.length > 20) {
        return res.status(400).json({ error: 'Никнейм должен быть не длиннее 20 символов' });
      }

      const usernameExists = await User.findOne({ username: nextUsername });
      if (usernameExists && usernameExists._id.toString() !== currentUser._id.toString()) {
        return res.status(400).json({ error: 'Этот никнейм уже занят' });
      }

      currentUser.username = nextUsername;
    }

    if (nextEmail) {
      const emailExists = await User.findOne({ email: nextEmail });
      if (emailExists && emailExists._id.toString() !== currentUser._id.toString()) {
        return res.status(400).json({ error: 'Email уже занят' });
      }

      currentUser.email = nextEmail;
    }

    if (nextPassword) {
      if (nextPassword.length < 6) {
        return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
      }

      currentUser.password = nextPassword;
    }

    if (req.file) {
      currentUser.avatar = '/uploads/avatars/' + req.file.filename;
    }

    await currentUser.save();

    const freshUser = await User.findById(currentUser._id).select('-password');

    return res.json({
      message: 'Профиль обновлён',
      user: buildProfileResponse(freshUser)
    });
  } catch (err) {
    console.error('Ошибка обновления профиля:', err);
    return res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
