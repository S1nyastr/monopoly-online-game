const mongoose = require('mongoose');

const boardCellSchema = new mongoose.Schema({
  pos: { type: Number, required: true },
  title: { type: String, default: '' },
  type: { type: String, default: 'property' }, // property | tax | chance | start | jail | free | goToJail
  color: { type: String, default: '' },

  price: { type: Number, default: 0 },
  rent: { type: Number, default: 0 },
  taxAmount: { type: Number, default: 0 },

  ownerId: { type: String, default: null },
  ownerColor: { type: String, default: null },

  mortgaged: { type: Boolean, default: false },
  mortgageTurnsLeft: { type: Number, default: 0 },

  // ===== для домиков / филиалов =====
  houseLevel: { type: Number, default: 0 },
  houseCost: { type: Number, default: 0 },
  mortgagePrice: { type: Number, default: 0 },
  redeemPrice: { type: Number, default: 0 },
  rentLevels: {
    type: [Number],
    default: []
  }
}, { _id: false });

const gamePlayerSchema = new mongoose.Schema({
  userId: { type: String, default: null },
  socketId: { type: String, default: null },

  username: { type: String, default: '' },
  avatar: { type: String, default: '/uploads/avatars/default.png' },
  color: { type: String, default: null },

  position: { type: Number, default: 0 },
  money: { type: Number, default: 15000 },

  inJail: { type: Boolean, default: false },
  jailTurns: { type: Number, default: 0 },
  bankrupt: { type: Boolean, default: false }
}, { _id: false });

const roomPlayerSchema = new mongoose.Schema({
  userId: { type: String, default: null },
  socketId: { type: String, default: null },
  username: { type: String, default: '' },
  avatar: { type: String, default: '/uploads/avatars/default.png' },
  color: { type: String, default: null }
}, { _id: false });

const pendingActionSchema = new mongoose.Schema({
  type: { type: String, default: null }, // buy | debt
  userId: { type: String, default: null },
  position: { type: Number, default: null },
  title: { type: String, default: '' },

  // buy
  price: { type: Number, default: 0 },

  // debt
  amount: { type: Number, default: 0 },
  creditorUserId: { type: String, default: null },
  creditorName: { type: String, default: '' },
  reason: { type: String, default: '' } // rent | tax | chance | debt
}, { _id: false });

const tradeOfferSchema = new mongoose.Schema({
  offerId: { type: String, default: '' },

  fromUserId: { type: String, default: null },
  fromUsername: { type: String, default: '' },

  toUserId: { type: String, default: null },
  toUsername: { type: String, default: '' },

  fromPropertyPositions: {
    type: [Number],
    default: []
  },

  fromPropertyTitles: {
    type: [String],
    default: []
  },

  toPropertyPositions: {
    type: [Number],
    default: []
  },

  toPropertyTitles: {
    type: [String],
    default: []
  },

  fromMoney: { type: Number, default: 0 },
  toMoney: { type: Number, default: 0 },

  createdAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const auctionParticipantSchema = new mongoose.Schema({
  userId: { type: String, default: null },
  username: { type: String, default: '' },
  socketId: { type: String, default: null },
  passed: { type: Boolean, default: false }
}, { _id: false });

const auctionStateSchema = new mongoose.Schema({
  active: { type: Boolean, default: false },

  position: { type: Number, default: null },
  title: { type: String, default: '' },

  startPrice: { type: Number, default: 0 },
  currentBid: { type: Number, default: 0 },

  leaderUserId: { type: String, default: null },
  leaderUsername: { type: String, default: '' },

  participants: {
    type: [auctionParticipantSchema],
    default: []
  }
}, { _id: false });

const finishRewardSchema = new mongoose.Schema({
  userId: { type: String, default: null },
  username: { type: String, default: '' },
  isWinner: { type: Boolean, default: false },
  expGained: { type: Number, default: 0 }
}, { _id: false });

const finishMetaSchema = new mongoose.Schema({
  finishedAt: { type: String, default: '' },
  winnerId: { type: String, default: null },
  winnerUsername: { type: String, default: '' },
  winnerColor: { type: String, default: null },
  totalMoves: { type: Number, default: 0 },
  totalRounds: { type: Number, default: 0 },
  expRewards: {
    type: [finishRewardSchema],
    default: []
  }
}, { _id: false });

const roomSchema = new mongoose.Schema({
  mode: {
    type: String,
    default: 'classic'
  },

  maxPlayers: {
    type: Number,
    default: 2
  },

  isPrivate: {
    type: Boolean,
    default: false
  },

  autoStart: {
    type: Boolean,
    default: false
  },

  creator: {
    userId: { type: String, default: null },
    socketId: { type: String, default: null },
    username: { type: String, default: '' },
    avatar: { type: String, default: '/uploads/avatars/default.png' }
  },

  players: {
    type: [roomPlayerSchema],
    default: []
  },

  game: {
    status: {
      type: String,
      default: 'waiting' // waiting | playing | finished
    },

    startedAt: {
      type: Date,
      default: null
    },

    totalMoves: {
      type: Number,
      default: 0
    },

    totalRounds: {
      type: Number,
      default: 0
    },

    turnIndex: {
      type: Number,
      default: 0
    },

    winnerId: {
      type: String,
      default: null
    },

    board: {
      type: [boardCellSchema],
      default: []
    },

    players: {
      type: [gamePlayerSchema],
      default: []
    },

    pendingAction: {
      type: pendingActionSchema,
      default: null
    },

    tradeOffers: {
      type: [tradeOfferSchema],
      default: []
    },

    auctionState: {
      type: auctionStateSchema,
      default: null
    },

    finishMeta: {
      type: finishMetaSchema,
      default: null
    }
  },

  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  versionKey: false
});

module.exports = mongoose.models.Room || mongoose.model('Room', roomSchema);
