const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 12;

function getRequiredExpForLevel(level) {
  const safeLevel = Math.max(1, Number(level || 1));
  return 100 + (safeLevel - 1) * 40;
}

function normalizeProgress(level, exp) {
  let safeLevel = Math.max(1, Number(level || 1));
  let safeExp = Math.max(0, Number(exp || 0));

  let need = getRequiredExpForLevel(safeLevel);

  while (safeExp >= need) {
    safeExp -= need;
    safeLevel += 1;
    need = getRequiredExpForLevel(safeLevel);
  }

  return {
    level: safeLevel,
    exp: safeExp
  };
}

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      trim: true,
      minlength: 3,
      maxlength: 20
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email format']
    },

    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 6,
      select: false
    },

    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user'
    },

    avatar: {
      type: String,
      default: '/uploads/avatars/default.png'
    },

    level: {
      type: Number,
      default: 1,
      min: 1
    },

    exp: {
      type: Number,
      default: 0,
      min: 0
    },

    gamesPlayed: {
      type: Number,
      default: 0,
      min: 0
    },

    wins: {
      type: Number,
      default: 0,
      min: 0
    },

    losses: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true
  }
);

// HASH PASSWORD BEFORE SAVE
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  this.password = await bcrypt.hash(this.password, salt);
});

// NORMALIZE LEVEL / EXP BEFORE SAVE
userSchema.pre('save', function () {
  const normalized = normalizeProgress(this.level, this.exp);
  this.level = normalized.level;
  this.exp = normalized.exp;
});

// PASSWORD CHECK
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) {
    throw new Error(
      'Password hash not loaded. Use .select("+password") when querying user for login.'
    );
  }

  return bcrypt.compare(candidatePassword, this.password);
};

// ADD EXP TO USER
userSchema.methods.addExp = function (amount = 0) {
  const add = Math.max(0, Number(amount || 0));
  const normalized = normalizeProgress(this.level, Number(this.exp || 0) + add);

  this.level = normalized.level;
  this.exp = normalized.exp;

  return {
    level: this.level,
    exp: this.exp,
    expAdded: add,
    expToNextLevel: getRequiredExpForLevel(this.level)
  };
};

// MATCH RESULT HELPERS
userSchema.methods.registerWin = function (expReward = 0) {
  this.gamesPlayed = Number(this.gamesPlayed || 0) + 1;
  this.wins = Number(this.wins || 0) + 1;
  return this.addExp(expReward);
};

userSchema.methods.registerLoss = function (expReward = 0) {
  this.gamesPlayed = Number(this.gamesPlayed || 0) + 1;
  this.losses = Number(this.losses || 0) + 1;
  return this.addExp(expReward);
};

// AVATAR URL
userSchema.virtual('avatarUrl').get(function () {
  return this.avatar || '/uploads/avatars/default.png';
});

// EXP TO NEXT LEVEL
userSchema.virtual('expToNextLevel').get(function () {
  return getRequiredExpForLevel(this.level);
});

userSchema.virtual('currentLevelExp').get(function () {
  return Number(this.exp || 0);
});

// CLEAN JSON RESPONSE
userSchema.methods.toJSON = function () {
  const obj = this.toObject({ virtuals: true });

  delete obj.password;
  delete obj.__v;

  return obj;
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);