const mongoose = require('mongoose');
const Room = require('../models/Room');
const User = require('../models/User');

const START_REWARD = 2000;
const START_MONEY = 20000;
const EXACT_START_BONUS = 1000;
const JAIL_POSITION = 10;
const BOARD_SIZE = 40;
const MORTGAGE_TURNS_LIMIT = 15;

const WIN_EXP_REWARD = 120;
const LOSE_EXP_REWARD = 45;

function roundTo50(v) {
  return Math.round(Number(v || 0) / 50) * 50;
}

function roundTo100(v) {
  return Math.round(Number(v || 0) / 100) * 100;
}

function buildRentLevels(price) {
  const base = Math.max(50, roundTo50(price * 0.08));
  return [
    base,
    base * 2,
    base * 5,
    base * 12,
    base * 18,
    base * 25
  ];
}

function enrichBoardCell(cell) {
  if (cell.type !== 'property') return { ...cell };

  const price = Number(cell.price || 0);
  const houseCost = Math.max(300, roundTo100(price * 0.35));
  const mortgagePrice = roundTo50(price * 0.5);
  const redeemPrice = roundTo50(mortgagePrice * 1.2);
  const rentLevels = buildRentLevels(price);

  return {
    ...cell,
    rentLevels,
    houseCost,
    mortgagePrice,
    redeemPrice
  };
}

const RAW_BOARD_TEMPLATE = [
  { pos: 0, title: 'Старт', type: 'start', price: 0, taxAmount: 0, color: '' },

  { pos: 1, title: 'Валберис', type: 'property', price: 600, color: '#8B4513' },
  { pos: 2, title: 'Озон', type: 'property', price: 700, color: '#8B4513' },
  { pos: 3, title: 'Я. Маркет', type: 'property', price: 800, color: '#8B4513' },
  { pos: 4, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },
  { pos: 5, title: 'Мазда', type: 'property', price: 1000, color: '#f52f81' },
  { pos: 6, title: 'Я. Музыка', type: 'property', price: 1200, color: '#1cdd16' },
  { pos: 7, title: 'Сбер Звук', type: 'property', price: 1300, color: '#1cdd16' },
  { pos: 8, title: 'Вк Музыка', type: 'property', price: 1400, color: '#1cdd16' },
  { pos: 9, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },

  { pos: 10, title: 'Тюрьма', type: 'jail', price: 0, taxAmount: 0, color: '' },

  { pos: 11, title: 'Окко', type: 'property', price: 1800, color: '#28adeb' },
  { pos: 12, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },
  { pos: 13, title: 'КиноПоиск', type: 'property', price: 2000, color: '#28adeb' },
  { pos: 14, title: 'Иви', type: 'property', price: 2200, color: '#28adeb' },
  { pos: 15, title: 'Хавал', type: 'property', price: 2400, color: '#f52f81' },
  { pos: 16, title: 'Налог', type: 'tax', price: 0, taxAmount: 500, color: '#ef4444' },
  { pos: 17, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },
  { pos: 18, title: 'Рос. Нефть', type: 'property', price: 2800, color: '#eb1ce0' },
  { pos: 19, title: 'Газпром', type: 'property', price: 3000, color: '#eb1ce0' },

  { pos: 20, title: 'FREE', type: 'free', price: 0, taxAmount: 0, color: '' },

  { pos: 21, title: '365 дней', type: 'property', price: 3200, color: '#b3e725' },
  { pos: 22, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },
  { pos: 23, title: 'Налог', type: 'tax', price: 0, taxAmount: 700, color: '#ef4444' },
  { pos: 24, title: 'Каждый день', type: 'property', price: 3400, color: '#b3e725' },
  { pos: 25, title: 'Ниссан', type: 'property', price: 3500, color: '#f52f81' },
  { pos: 26, title: 'Шанс', type: 'chance', price: 0, taxAmount: 0, color: '#ef4444' },
  { pos: 27, title: 'Вк', type: 'property', price: 3600, color: '#f59e0b' },
  { pos: 28, title: 'Макс', type: 'property', price: 3700, color: '#f59e0b' },
  { pos: 29, title: 'Одноклассники', type: 'property', price: 3800, color: '#f59e0b' },

  { pos: 30, title: 'GO TO', type: 'goToJail', price: 0, taxAmount: 0, color: '' },

  { pos: 31, title: 'Вкусно и точка', type: 'property', price: 3900, color: '#0affff' },
  { pos: 32, title: 'Налог', type: 'tax', price: 0, taxAmount: 900, color: '#ef4444' },
  { pos: 33, title: 'Ростикс', type: 'property', price: 3950, color: '#0affff' },
  { pos: 34, title: 'Пхали Хинкали', type: 'property', price: 3980, color: '#0affff' },
  { pos: 35, title: 'Хонда', type: 'property', price: 4000, color: '#f52f81' },
  { pos: 36, title: 'Сбербанк', type: 'property', price: 3700, color: '#065f46' },
  { pos: 37, title: 'ТБанк', type: 'property', price: 3850, color: '#065f46' },
  { pos: 38, title: 'Налог', type: 'tax', price: 0, taxAmount: 1200, color: '#ef4444' },
  { pos: 39, title: 'Втб', type: 'property', price: 4000, color: '#065f46' }
];

const BOARD_TEMPLATE = RAW_BOARD_TEMPLATE.map(enrichBoardCell);

const CHANCE_CARDS = [
  { kind: 'money', amount: 1500, text: 'Шанс: получите $1500' },
  { kind: 'money', amount: 1000, text: 'Шанс: получите $1000' },
  { kind: 'money', amount: -500, text: 'Шанс: штраф $500' },
  { kind: 'money', amount: -1000, text: 'Шанс: штраф $1000' },
  { kind: 'moveStart', text: 'Шанс: отправляйтесь на Старт и получите $2000' },
  { kind: 'goToJail', text: 'Шанс: отправляйтесь в тюрьму' }
];

function createBoardState() {
  return BOARD_TEMPLATE.map((cell) => ({
    ...cell,
    ownerId: null,
    ownerColor: null,
    mortgaged: false,
    mortgageTurnsLeft: 0,
    houseLevel: 0
  }));
}

function hydrateExistingBoard(board = []) {
  return board.map((oldCell) => {
    const templateCell = BOARD_TEMPLATE.find((c) => Number(c.pos) === Number(oldCell.pos));

    if (!templateCell) {
      return {
        ...oldCell,
        mortgaged: Boolean(oldCell.mortgaged),
        mortgageTurnsLeft: Math.max(0, Number(oldCell.mortgageTurnsLeft || 0)),
        houseLevel: Number(oldCell.houseLevel || 0)
      };
    }

    return {
      ...templateCell,
      ...oldCell,
      rentLevels: Array.isArray(oldCell.rentLevels) && oldCell.rentLevels.length
        ? oldCell.rentLevels
        : templateCell.rentLevels,
      houseCost: Number(oldCell.houseCost || 0) > 0
        ? Number(oldCell.houseCost)
        : Number(templateCell.houseCost || 0),
      mortgagePrice: Number(oldCell.mortgagePrice || 0) > 0
        ? Number(oldCell.mortgagePrice)
        : Number(templateCell.mortgagePrice || 0),
      redeemPrice: Number(oldCell.redeemPrice || 0) > 0
        ? Number(oldCell.redeemPrice)
        : Number(templateCell.redeemPrice || 0),
      price: Number(oldCell.price || 0) > 0
        ? Number(oldCell.price)
        : Number(templateCell.price || 0),
      taxAmount: Number(oldCell.taxAmount || 0) > 0
        ? Number(oldCell.taxAmount)
        : Number(templateCell.taxAmount || 0),
      mortgaged: Boolean(oldCell.mortgaged),
      mortgageTurnsLeft: Math.max(0, Number(oldCell.mortgageTurnsLeft || 0)),
      houseLevel: Math.max(0, Math.min(5, Number(oldCell.houseLevel || 0)))
    };
  });
}

function serializeGameState(room) {
  return {
    roomId: room._id.toString(),
    mode: room.mode,
    startedAt: room.game?.startedAt || null,
    totalMoves: room.game?.totalMoves || 0,
    totalRounds: room.game?.totalRounds || 0,
    turnIndex: room.game?.turnIndex || 0,
    winnerId: room.game?.winnerId || null,
    pendingAction: room.game?.pendingAction || null,
    auctionState: room.game?.auctionState || null,
    finishMeta: room.game?.finishMeta || null,
    players: room.game?.players || [],
    board: room.game?.board || [],
    status: room.game?.status || 'waiting'
  };
}

module.exports = (io) => {
  io.on('connection', async (socket) => {
    const colors = ['red', 'blue', 'green', 'yellow', 'purple', 'orange'];

    io.emit('roomsList', await Room.find());

    const getRoomIdFromPayload = (payload) => {
      const roomId =
        typeof payload === 'string'
          ? payload
          : (payload?.roomId || payload?._id || payload?.id);

      if (!roomId || typeof roomId !== 'string') return null;
      if (roomId.includes('[object Object]')) return null;
      return roomId;
    };

    const getUserIdFromPayload = (payload) => {
      const userId =
        (typeof payload === 'object' && payload)
          ? (
              payload.userId ||
              payload._id ||
              payload.id ||
              payload.user?._id ||
              payload.user?.id ||
              payload.user?.userId
            )
          : null;

      return userId ? String(userId) : null;
    };

    const getUsernameFromPayload = (payload) => {
      const username =
        (typeof payload === 'object' && payload)
          ? (payload.username || payload.user?.username)
          : null;

      return username ? String(username) : null;
    };

    const normalizeUserId = (userLike) => {
      if (!userLike) return null;
      const value = String(
        userLike.userId ||
        userLike._id ||
        userLike.id ||
        userLike.user?._id ||
        userLike.user?.id ||
        userLike.user?.userId ||
        ''
      ).trim();

      return value || null;
    };

    const emitGameStateToRoom = (room) => {
      io.to(room._id.toString()).emit('gameState', serializeGameState(room));
    };

    const emitGameLog = (roomId, text) => {
      io.to(roomId.toString()).emit('gameLog', { text });
    };

    const emitGameError = (socketId, text) => {
      io.to(socketId).emit('gameActionError', { text });
    };

    function clonePlayer(p) {
      return p?.toObject ? p.toObject() : { ...p };
    }

    function getBoardCell(game, pos) {
      return game.board.find((c) => Number(c.pos) === Number(pos)) || null;
    }

    function getBoardCells(game, positions = []) {
      return positions.map((pos) => getBoardCell(game, pos)).filter(Boolean);
    }

    function getTemplateCellByPos(pos) {
      return BOARD_TEMPLATE.find((c) => Number(c.pos) === Number(pos)) || null;
    }

    function getActivePlayers(game) {
      return game.players.filter((p) => !p.bankrupt);
    }

    function getPlayerIndexByIdentity(game, { userId, username, socketId }) {
      return game.players.findIndex((p) => {
        if (userId && p.userId && String(p.userId) === String(userId)) return true;
        if (username && p.username && String(p.username) === String(username)) return true;
        if (socketId && p.socketId && p.socketId === socketId) return true;
        return false;
      });
    }

    function getPlayerByIdentity(game, { userId, username, socketId }) {
      const idx = getPlayerIndexByIdentity(game, { userId, username, socketId });
      if (idx === -1) return null;
      return game.players[idx];
    }

    function advanceTurn(game) {
      if (!game.players.length) {
        game.turnIndex = 0;
        return;
      }

      let next = game.turnIndex;
      for (let i = 0; i < game.players.length; i++) {
        next = (next + 1) % game.players.length;
        if (!game.players[next].bankrupt) {
          game.turnIndex = next;
          return;
        }
      }

      game.turnIndex = 0;
    }

    function getPropertyGroup(game, cell) {
      if (!cell || cell.type !== 'property' || !cell.color) return [];
      return game.board.filter((item) => item.type === 'property' && String(item.color || '') === String(cell.color || ''));
    }

    function playerOwnsFullGroup(game, playerUserId, cell) {
      const group = getPropertyGroup(game, cell);
      if (!group.length) return false;
      return group.every((item) => String(item.ownerId || '') === String(playerUserId || ''));
    }

    function getRentForProperty(game, cell) {
      if (!cell || cell.type !== 'property') return 0;
      if (cell.mortgaged) return 0;

      const houseLevel = Math.max(0, Math.min(5, Number(cell.houseLevel || 0)));
      let levels = Array.isArray(cell.rentLevels) ? cell.rentLevels : [];

      if (!levels.length) {
        const templateCell = getTemplateCellByPos(cell.pos);
        levels = Array.isArray(templateCell?.rentLevels) ? templateCell.rentLevels : [];
      }

      if (!levels.length) {
        levels = buildRentLevels(Number(cell.price || 0));
      }

      return Number(levels[houseLevel] || levels[0] || 0);
    }

    function getSafeTaxAmount(cell) {
      if (!cell) return 0;

      const currentTax = Number(cell.taxAmount || 0);
      if (currentTax > 0) return currentTax;

      const templateCell = getTemplateCellByPos(cell.pos);
      const templateTax = Number(templateCell?.taxAmount || 0);

      return templateTax > 0 ? templateTax : 0;
    }

    function getSafeRentAmount(game, cell) {
      if (!cell || cell.type !== 'property') return 0;
      if (cell.mortgaged) return 0;

      let rent = getRentForProperty(game, cell);
      if (rent > 0) return rent;

      const templateCell = getTemplateCellByPos(cell.pos);
      if (templateCell) {
        const houseLevel = Math.max(0, Math.min(5, Number(cell.houseLevel || 0)));
        const templateLevels = Array.isArray(templateCell.rentLevels) ? templateCell.rentLevels : [];

        rent = Number(templateLevels[houseLevel] || templateLevels[0] || 0);
        if (rent > 0) return rent;
      }

      const fallbackLevels = buildRentLevels(Number(cell.price || templateCell?.price || 0));
      const houseLevel = Math.max(0, Math.min(5, Number(cell.houseLevel || 0)));

      return Number(fallbackLevels[houseLevel] || fallbackLevels[0] || 0);
    }

    function releaseProperties(game, userId) {
      game.board = game.board.map((cell) => {
        if (cell.ownerId && String(cell.ownerId) === String(userId)) {
          return {
            ...cell,
            ownerId: null,
            ownerColor: null,
            mortgaged: false,
            mortgageTurnsLeft: 0,
            houseLevel: 0
          };
        }
        return cell;
      });
    }

    function removeTradeOffersForUser(game, userId, username) {
      if (!Array.isArray(game.tradeOffers)) {
        game.tradeOffers = [];
        return;
      }

      game.tradeOffers = game.tradeOffers.filter((offer) => {
        const byFromUserId = userId && String(offer.fromUserId || '') === String(userId);
        const byToUserId = userId && String(offer.toUserId || '') === String(userId);
        const byFromUsername = username && String(offer.fromUsername || '') === String(username);
        const byToUsername = username && String(offer.toUsername || '') === String(username);

        return !(byFromUserId || byToUserId || byFromUsername || byToUsername);
      });
    }

    function processMortgageTurnExpiryForPlayer(room, player) {
      if (!room?.game?.board || !player?.userId) return;

      room.game.board = room.game.board.map((cell) => {
        if (
          cell.type !== 'property' ||
          !cell.ownerId ||
          String(cell.ownerId) !== String(player.userId) ||
          !cell.mortgaged
        ) {
          return cell;
        }

        const nextTurns = Math.max(0, Number(cell.mortgageTurnsLeft || 0) - 1);

        if (nextTurns <= 0) {
          emitGameLog(
            room._id.toString(),
            `Срок выкупа поля "${cell.title}" истёк. Поле снова доступно для покупки.`
          );

          return {
            ...cell,
            ownerId: null,
            ownerColor: null,
            mortgaged: false,
            mortgageTurnsLeft: 0,
            houseLevel: 0
          };
        }

        return {
          ...cell,
          mortgageTurnsLeft: nextTurns
        };
      });
    }

    function buildFinishMeta(room, winner) {
      const players = Array.isArray(room.game?.players) ? room.game.players : [];

      const expRewards = players.map((p) => ({
        userId: p.userId || null,
        username: p.username || 'Игрок',
        isWinner: String(p.userId || '') === String(winner?.userId || ''),
        expGained: String(p.userId || '') === String(winner?.userId || '')
          ? WIN_EXP_REWARD
          : LOSE_EXP_REWARD
      }));

      return {
        finishedAt: new Date().toISOString(),
        winnerId: winner?.userId || null,
        winnerUsername: winner?.username || 'Игрок',
        winnerColor: winner?.color || null,
        totalMoves: Number(room.game?.totalMoves || 0),
        totalRounds: Number(room.game?.totalRounds || 0),
        expRewards
      };
    }

    async function findUserForReward(reward, gamePlayer) {
      const rewardUserId = String(reward?.userId || '').trim();
      const rewardUsername = String(reward?.username || '').trim();
      const gameUsername = String(gamePlayer?.username || '').trim();

      let user = null;

      if (rewardUserId && mongoose.Types.ObjectId.isValid(rewardUserId)) {
        user = await User.findById(rewardUserId);
      }

      if (!user && rewardUsername) {
        user = await User.findOne({ username: rewardUsername });
      }

      if (!user && gameUsername) {
        user = await User.findOne({ username: gameUsername });
      }

      return user;
    }

    async function applyFinishMetaToUsers(room) {
      try {
        const finishMeta = room?.game?.finishMeta;
        const players = Array.isArray(room?.game?.players) ? room.game.players : [];

        if (!finishMeta || !Array.isArray(finishMeta.expRewards) || finishMeta.expRewards.length === 0) {
          return;
        }

        for (const reward of finishMeta.expRewards) {
          const rewardUserId = String(reward.userId || '').trim();
          const rewardUsername = String(reward.username || '').trim();

          const gamePlayer = players.find((p) => {
            if (rewardUserId && String(p.userId || '') === rewardUserId) return true;
            if (rewardUsername && String(p.username || '') === rewardUsername) return true;
            return false;
          }) || null;

          const user = await findUserForReward(reward, gamePlayer);

          if (!user) {
            console.warn('applyFinishMetaToUsers: user not found', {
              rewardUserId,
              rewardUsername
            });
            continue;
          }

          const expReward = Math.max(0, Number(reward.expGained || 0));

          if (reward.isWinner) {
            user.registerWin(expReward);
          } else {
            user.registerLoss(expReward);
          }

          await user.save();

          console.log('applyFinishMetaToUsers: saved progress', {
            username: user.username,
            level: user.level,
            exp: user.exp,
            gamesPlayed: user.gamesPlayed,
            wins: user.wins,
            losses: user.losses
          });
        }
      } catch (err) {
        console.error('applyFinishMetaToUsers error:', err);
      }
    }

    function emitGameFinished(room) {
      if (!room?.game?.finishMeta) return;
      io.to(room._id.toString()).emit('gameFinished', {
        roomId: room._id.toString(),
        winnerId: room.game.finishMeta.winnerId,
        winnerUsername: room.game.finishMeta.winnerUsername,
        winnerColor: room.game.finishMeta.winnerColor,
        totalMoves: room.game.finishMeta.totalMoves,
        totalRounds: room.game.finishMeta.totalRounds,
        finishedAt: room.game.finishMeta.finishedAt,
        expRewards: room.game.finishMeta.expRewards || []
      });
    }

    async function checkWinner(room) {
      if (!room?.game) return false;
      if (room.game.status === 'finished' && room.game.winnerId) return true;

      const active = getActivePlayers(room.game);
      if (active.length === 1) {
        const winner = active[0];

        room.game.status = 'finished';
        room.game.winnerId = winner.userId || null;
        room.game.pendingAction = null;
        room.game.auctionState = null;
        room.game.tradeOffers = [];
        room.game.finishMeta = buildFinishMeta(room, winner);

        room.markModified('game');
        await room.save();

        await applyFinishMetaToUsers(room);

        emitGameLog(room._id.toString(), `Победитель: ${winner.username}`);
        emitGameFinished(room);
        return true;
      }

      return false;
    }

    function removePlayerFromAuction(game, player) {
      const auction = game?.auctionState;
      if (!auction?.active || !player) return false;

      const playerUserId = String(player.userId || '');
      let changed = false;

      auction.participants = (auction.participants || []).filter((participant) => {
        const sameUser = String(participant.userId || '') === playerUserId;
        if (sameUser) changed = true;
        return !sameUser;
      });

      if (String(auction.leaderUserId || '') === playerUserId) {
        auction.leaderUserId = null;
        auction.leaderUsername = '';
        auction.currentBid = Number(auction.startPrice || 0) - 100;
        changed = true;
      }

      if ((auction.participants || []).length === 0) {
        game.auctionState = null;
        changed = true;
      }

      return changed;
    }

    async function bankruptPlayer(room, player, reasonText) {
      if (!player || player.bankrupt) return false;

      player.bankrupt = true;
      player.money = 0;
      player.inJail = false;
      player.jailTurns = 0;

      releaseProperties(room.game, player.userId);
      removeTradeOffersForUser(room.game, player.userId, player.username);

      if (
        room.game.pendingAction &&
        String(room.game.pendingAction.userId || '') === String(player.userId || '')
      ) {
        room.game.pendingAction = null;
      }

      removePlayerFromAuction(room.game, player);

      emitGameLog(room._id.toString(), `${player.username} обанкротился${reasonText ? ` (${reasonText})` : ''}`);
      await checkWinner(room);
      return true;
    }

    function getPlayerPotentialLiquidValue(game, player) {
      if (!player || player.bankrupt) return 0;

      let total = Number(player.money || 0);

      for (const cell of (game.board || [])) {
        if (cell.type !== 'property') continue;
        if (String(cell.ownerId || '') !== String(player.userId || '')) continue;

        if (!cell.mortgaged) {
          total += Number(cell.mortgagePrice || 0);
        }

        const houseLevel = Math.max(0, Number(cell.houseLevel || 0));
        const houseCost = Number(cell.houseCost || 0);

        if (houseLevel > 0 && houseCost > 0) {
          total += houseLevel * roundTo50(houseCost * 0.5);
        }
      }

      return total;
    }

    function canPlayerPotentiallyCoverAmount(game, player, amount) {
      return getPlayerPotentialLiquidValue(game, player) >= Number(amount || 0);
    }

    function createDebtPendingAction(room, player, options = {}) {
      const reason = options.reason || 'debt';
      const position = Number.isFinite(Number(options.position)) ? Number(options.position) : null;
      const creditorUserId = options.creditorUserId || null;
      const creditorName = options.creditorName || null;
      const title = options.title || 'Погашение долга';

      let amount = Number(options.amount || 0);

      const cellFromBoard =
        position !== null ? getBoardCell(room.game, position) : null;

      const cellFromTemplate =
        position !== null ? getTemplateCellByPos(position) : null;

      const cell = cellFromBoard || cellFromTemplate || null;

      if (reason === 'tax') {
        amount = getSafeTaxAmount(cell);
      } else if (reason === 'rent') {
        amount = getSafeRentAmount(room.game, cell);
      } else if (reason === 'chance' && amount <= 0) {
        amount = Math.max(0, Number(options.amount || 0));
      }

      room.game.pendingAction = {
        type: 'debt',
        userId: player.userId,
        position,
        title,
        amount: Math.max(0, Number(amount || 0)),
        creditorUserId,
        creditorName,
        reason
      };
    }

    async function resolveAuctionIfFinished(room) {
      const auction = room.game?.auctionState;
      if (!auction || !auction.active) return false;

      const participants = auction.participants || [];
      const leaderUserId = String(auction.leaderUserId || '');

      if (participants.length === 0) {
        room.game.auctionState = null;
        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
        return true;
      }

      const othersStillIn = participants.filter((p) => {
        if (leaderUserId && String(p.userId || '') === leaderUserId) return false;
        return !p.passed;
      });

      if (leaderUserId && othersStillIn.length === 0) {
        const winner = room.game.players.find((p) => String(p.userId || '') === leaderUserId);
        const cell = getBoardCell(room.game, auction.position);

        if (!winner || !cell || cell.ownerId || winner.bankrupt) {
          room.game.auctionState = null;
          room.markModified('game');
          await room.save();
          emitGameStateToRoom(room);
          return true;
        }

        const price = Number(auction.currentBid || 0);

        if (Number(winner.money || 0) < price) {
          emitGameLog(room._id.toString(), `${winner.username} не смог оплатить аукцион за "${cell.title}"`);
          room.game.auctionState = null;
          advanceTurn(room.game);
          room.markModified('game');
          await room.save();
          emitGameStateToRoom(room);
          return true;
        }

        winner.money -= price;
        cell.ownerId = winner.userId;
        cell.ownerColor = winner.color || null;
        cell.houseLevel = 0;
        cell.mortgaged = false;
        cell.mortgageTurnsLeft = 0;

        emitGameLog(
          room._id.toString(),
          `${winner.username} выиграл аукцион за "${cell.title}" за $${price}`
        );

        room.game.auctionState = null;
        advanceTurn(room.game);

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
        return true;
      }

      const nobodyBidYet = !auction.leaderUserId;
      const everyonePassed = participants.every((p) => p.passed);

      if (nobodyBidYet && everyonePassed) {
        emitGameLog(room._id.toString(), `Аукцион за "${auction.title}" завершён без победителя`);
        room.game.auctionState = null;
        advanceTurn(room.game);
        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
        return true;
      }

      return false;
    }

    function startAuction(room, cell, excludedUserId = null) {
      const activePlayers = (room.game.players || []).filter((p) => {
        if (p.bankrupt) return false;
        if (excludedUserId && String(p.userId || '') === String(excludedUserId)) return false;
        return true;
      });

      if (activePlayers.length === 1) {
        const onlyPlayer = activePlayers[0];

        if (Number(onlyPlayer.money || 0) >= Number(cell.price || 0) + 100) {
          const winner = room.game.players.find(
            (p) => String(p.userId || '') === String(onlyPlayer.userId || '')
          );

          if (winner) {
            const finalPrice = Number(cell.price || 0) + 100;
            winner.money -= finalPrice;
            cell.ownerId = winner.userId;
            cell.ownerColor = winner.color || null;
            cell.houseLevel = 0;
            cell.mortgaged = false;
            cell.mortgageTurnsLeft = 0;

            emitGameLog(
              room._id.toString(),
              `${winner.username} автоматически выиграл аукцион за "${cell.title}" за $${finalPrice}, так как других участников нет`
            );

            advanceTurn(room.game);
            return;
          }
        } else {
          emitGameLog(
            room._id.toString(),
            `Аукцион за "${cell.title}" отменён: единственный доступный участник не может оплатить стартовую ставку`
          );
          advanceTurn(room.game);
          return;
        }
      }

      room.game.auctionState = {
        active: true,
        position: Number(cell.pos),
        title: cell.title,
        startPrice: Number(cell.price || 0) + 100,
        currentBid: Number(cell.price || 0),
        leaderUserId: null,
        leaderUsername: '',
        participants: activePlayers.map((p) => ({
          userId: p.userId,
          username: p.username,
          socketId: p.socketId || null,
          passed: false
        }))
      };

      emitGameLog(
        room._id.toString(),
        `Начался аукцион за "${cell.title}". Участвуют ${activePlayers.length} игрок(а). Стартовая ставка: $${Number(cell.price || 0) + 100}`
      );
    }

    function getAuctionParticipant(auctionState, userId, username, socketId) {
      return (auctionState?.participants || []).find((p) => {
        if (userId && p.userId && String(p.userId) === String(userId)) return true;
        if (username && p.username && String(p.username) === String(username)) return true;
        if (socketId && p.socketId && p.socketId === socketId) return true;
        return false;
      }) || null;
    }

    async function ensureGame(roomDoc, options = {}) {
      const { forcePlaying = false } = options;

      if (!roomDoc.game) roomDoc.game = {};

      const shuffledColors = [...colors].sort(() => 0.5 - Math.random());

      roomDoc.players = (roomDoc.players || []).map((p, i) => ({
        ...clonePlayer(p),
        color: p.color || shuffledColors[i]
      }));

      if (!roomDoc.game.players || roomDoc.game.players.length === 0) {
        roomDoc.game.players = roomDoc.players.map((p) => ({
          userId: p.userId ? String(p.userId) : null,
          socketId: p.socketId || null,
          username: p.username,
          avatar: p.avatar,
          color: p.color,
          position: 0,
          money: START_MONEY,
          inJail: false,
          jailTurns: 0,
          bankrupt: false
        }));
      }

      if (!roomDoc.game.board || roomDoc.game.board.length === 0) {
        roomDoc.game.board = createBoardState();
      } else {
        roomDoc.game.board = hydrateExistingBoard(roomDoc.game.board);
      }

      if (!Array.isArray(roomDoc.game.tradeOffers)) {
        roomDoc.game.tradeOffers = [];
      }

      if (forcePlaying) {
        roomDoc.game.status = 'playing';
      } else if (!roomDoc.game.status || roomDoc.game.status === 'waiting') {
        roomDoc.game.status = 'playing';
      }

      roomDoc.game.startedAt = roomDoc.game.startedAt || new Date();
      roomDoc.game.totalMoves = Number(roomDoc.game.totalMoves || 0);
      roomDoc.game.totalRounds = Number(roomDoc.game.totalRounds || 0);
      roomDoc.game.turnIndex = Number.isInteger(roomDoc.game.turnIndex) ? roomDoc.game.turnIndex : 0;
      roomDoc.game.pendingAction = roomDoc.game.pendingAction || null;
      roomDoc.game.tradeOffers = roomDoc.game.tradeOffers || [];
      roomDoc.game.auctionState = roomDoc.game.auctionState || null;
      roomDoc.game.winnerId = roomDoc.game.winnerId || null;
      roomDoc.game.finishMeta = roomDoc.game.finishMeta || null;

      roomDoc.markModified('players');
      roomDoc.markModified('game');
      await roomDoc.save();
      return roomDoc;
    }

    async function applyChanceCard(room, player) {
      const card = CHANCE_CARDS[Math.floor(Math.random() * CHANCE_CARDS.length)];
      emitGameLog(room._id.toString(), `${player.username}: ${card.text}`);

      if (card.kind === 'money') {
        if (card.amount >= 0) {
          player.money += card.amount;
          return { waitDecision: false };
        }

        const debtAmount = Math.abs(Number(card.amount || 0));
        if (Number(player.money || 0) >= debtAmount) {
          player.money -= debtAmount;
          emitGameLog(room._id.toString(), `${player.username} оплатил штраф $${debtAmount}`);
          return { waitDecision: false };
        }

        if (!canPlayerPotentiallyCoverAmount(room.game, player, debtAmount)) {
          await bankruptPlayer(room, player, 'не смог оплатить штраф по карте шанса');
          return { waitDecision: false };
        }

        createDebtPendingAction(room, player, {
          amount: debtAmount,
          creditorUserId: null,
          creditorName: null,
          reason: 'chance',
          title: 'Оплата штрафа',
          position: Number(player.position || 0)
        });

        emitGameLog(
          room._id.toString(),
          `${player.username} должен оплатить штраф $${debtAmount}. Ход продолжится после погашения долга.`
        );

        return { waitDecision: true };
      }

      if (card.kind === 'moveStart') {
        player.position = 0;
        player.money += START_REWARD;
        room.game.totalRounds += 1;
        emitGameLog(room._id.toString(), `${player.username} отправился на START и получил $${START_REWARD}`);
        return { waitDecision: false };
      }

      if (card.kind === 'goToJail') {
        player.position = JAIL_POSITION;
        player.inJail = true;
        player.jailTurns = 2;
        return { waitDecision: false };
      }

      return { waitDecision: false };
    }

    async function resolveLanding(room, player, currentSocketId) {
      const cell = getBoardCell(room.game, player.position);
      if (!cell) return { waitDecision: false };

      if (cell.type === 'start') {
        player.money += EXACT_START_BONUS;
        emitGameLog(room._id.toString(), `${player.username} остановился на START и получил бонус $${EXACT_START_BONUS}`);
        return { waitDecision: false };
      }

      if (cell.type === 'free') {
        emitGameLog(room._id.toString(), `${player.username} отдыхает на FREE`);
        return { waitDecision: false };
      }

      if (cell.type === 'jail') {
        emitGameLog(room._id.toString(), `${player.username} просто посетил тюрьму`);
        return { waitDecision: false };
      }

      if (cell.type === 'goToJail') {
        player.position = JAIL_POSITION;
        player.inJail = true;
        player.jailTurns = 2;
        emitGameLog(room._id.toString(), `${player.username} отправлен в тюрьму`);
        return { waitDecision: false };
      }

      if (cell.type === 'tax') {
        const taxAmount = getSafeTaxAmount(cell);

        if (taxAmount <= 0) {
          emitGameLog(
            room._id.toString(),
            `${player.username} попал на налог "${cell.title}", но сумма налога не найдена`
          );
          return { waitDecision: false };
        }

        if (Number(player.money || 0) >= taxAmount) {
          player.money -= taxAmount;
          emitGameLog(room._id.toString(), `${player.username} заплатил налог $${taxAmount}`);
          return { waitDecision: false };
        }

        if (!canPlayerPotentiallyCoverAmount(room.game, player, taxAmount)) {
          await bankruptPlayer(room, player, 'не смог оплатить налог');
          return { waitDecision: false };
        }

        createDebtPendingAction(room, player, {
          amount: taxAmount,
          creditorUserId: null,
          creditorName: null,
          reason: 'tax',
          title: 'Оплата налога',
          position: Number(cell.pos)
        });

        emitGameLog(
          room._id.toString(),
          `${player.username} должен оплатить налог $${taxAmount}. Ход продолжится после погашения долга.`
        );

        return { waitDecision: true };
      }

      if (cell.type === 'chance') {
        return await applyChanceCard(room, player);
      }

      if (cell.type === 'property') {
        if (!cell.ownerId) {
          if (player.money >= Number(cell.price || 0)) {
            room.game.pendingAction = {
              type: 'buy',
              userId: player.userId,
              position: cell.pos,
              title: cell.title,
              price: cell.price
            };

            io.to(currentSocketId).emit('buyOffer', {
              roomId: room._id.toString(),
              userId: player.userId,
              position: cell.pos,
              title: cell.title,
              price: cell.price
            });

            emitGameLog(room._id.toString(), `${player.username} может купить "${cell.title}" за $${cell.price}`);
            return { waitDecision: true };
          }

          emitGameLog(room._id.toString(), `${player.username} не хватает денег на "${cell.title}" ($${cell.price})`);
          return { waitDecision: false };
        }

        if (String(cell.ownerId) === String(player.userId)) {
          emitGameLog(room._id.toString(), `${player.username} попал на своё поле "${cell.title}"`);
          return { waitDecision: false };
        }

        if (cell.mortgaged) {
          emitGameLog(room._id.toString(), `${player.username} попал на заложенное поле "${cell.title}". Аренда не взимается.`);
          return { waitDecision: false };
        }

        const owner = room.game.players.find((p) => String(p.userId) === String(cell.ownerId));
        const rent = getSafeRentAmount(room.game, cell);

        if (Number(player.money || 0) >= rent) {
          player.money -= rent;
          if (owner && !owner.bankrupt) {
            owner.money += rent;
          }

          emitGameLog(
            room._id.toString(),
            `${player.username} заплатил аренду $${rent} игроку ${owner?.username || 'владельцу'} за "${cell.title}"${Number(cell.houseLevel || 0) > 0 ? ` (уровень ${cell.houseLevel})` : ''}`
          );

          return { waitDecision: false };
        }

        if (!canPlayerPotentiallyCoverAmount(room.game, player, rent)) {
          await bankruptPlayer(room, player, 'не смог оплатить аренду');
          return { waitDecision: false };
        }

        createDebtPendingAction(room, player, {
          amount: rent,
          creditorUserId: owner?.userId || null,
          creditorName: owner?.username || null,
          reason: 'rent',
          title: 'Оплата аренды',
          position: Number(cell.pos)
        });

        emitGameLog(
          room._id.toString(),
          `${player.username} должен оплатить аренду $${rent} игроку ${owner?.username || 'владельцу'} за "${cell.title}". Ход продолжится после погашения долга.`
        );

        return { waitDecision: true };
      }

      return { waitDecision: false };
    }

    socket.on('gameChat', ({ roomId, username, text }) => {
      try {
        if (!roomId || typeof roomId !== 'string') return;
        if (!text || !String(text).trim()) return;

        io.to(roomId.toString()).emit('gameChat', {
          username: username || 'Гость',
          text: String(text).trim()
        });
      } catch (e) {
        console.error('gameChat error:', e);
      }
    });

    socket.on('createRoom', async (data) => {
      const creatorUserId = normalizeUserId(data);

      const room = new Room({
        mode: data.mode,
        maxPlayers: Number(data.maxPlayers),
        isPrivate: !!data.isPrivate,
        autoStart: !!data.autoStart,
        creator: {
          socketId: socket.id,
          userId: creatorUserId,
          username: data.username,
          avatar: data.avatar
        },
        players: [{
          socketId: socket.id,
          userId: creatorUserId,
          username: data.username,
          avatar: data.avatar
        }]
      });

      await room.save();
      socket.join(room._id.toString());
      io.emit('roomsList', await Room.find());
    });

    socket.on('joinRoom', async ({ roomId, user }) => {
      const joinUserId = normalizeUserId(user);
      const room = await Room.findById(roomId);
      if (!room) return;

      if (joinUserId && room.players.find((p) => String(p.userId) === joinUserId)) {
        room.players = room.players.map((p) => {
          if (String(p.userId) === joinUserId) return { ...clonePlayer(p), socketId: socket.id };
          return p;
        });

        await room.save();
        socket.join(room._id.toString());
        io.emit('roomsList', await Room.find());
        return;
      }

      if (room.players.length >= room.maxPlayers) return;

      room.players.push({
        socketId: socket.id,
        userId: joinUserId,
        username: user.username,
        avatar: user.avatar
      });

      await room.save();
      socket.join(room._id.toString());
      io.emit('roomsList', await Room.find());

      if (room.autoStart && room.players.length === room.maxPlayers) {
        const startedRoom = await ensureGame(room, { forcePlaying: true });

        io.to(startedRoom._id.toString()).emit('startGame', {
          roomId: startedRoom._id.toString(),
          mode: startedRoom.mode
        });

        emitGameStateToRoom(startedRoom);
      }
    });

    socket.on('manualStart', async (payload) => {
      const roomId = getRoomIdFromPayload(payload);
      const userId = getUserIdFromPayload(payload);
      if (!roomId) return;

      const room = await Room.findById(roomId);
      if (!room) return;

      const isCreator =
        (userId && room.creator?.userId && String(room.creator.userId) === String(userId)) ||
        (room.creator?.socketId === socket.id);

      if (!isCreator) return;

      const startedRoom = await ensureGame(room, { forcePlaying: true });

      io.to(startedRoom._id.toString()).emit('startGame', {
        roomId: startedRoom._id.toString(),
        mode: startedRoom.mode
      });

      emitGameStateToRoom(startedRoom);
    });

    socket.on('joinGameRoom', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room) return;

        socket.join(room._id.toString());

        if (room.game?.players?.length || room.game?.board?.length || room.game?.status === 'playing' || room.game?.status === 'finished') {
          await ensureGame(room);
        }

        const changed = rebindPlayerSockets(room, userId, username);
        if (changed) {
          room.markModified('players');
          room.markModified('game');
          await room.save();
        }

        io.to(socket.id).emit('gameState', serializeGameState(room));

        if (room.game?.status === 'finished' && room.game?.finishMeta) {
          io.to(socket.id).emit('gameFinished', {
            roomId: room._id.toString(),
            winnerId: room.game.finishMeta.winnerId,
            winnerUsername: room.game.finishMeta.winnerUsername,
            winnerColor: room.game.finishMeta.winnerColor,
            totalMoves: room.game.finishMeta.totalMoves,
            totalRounds: room.game.finishMeta.totalRounds,
            finishedAt: room.game.finishMeta.finishedAt,
            expRewards: room.game.finishMeta.expRewards || []
          });
        }

        const offersForUser = (room.game?.tradeOffers || []).filter((offer) => {
          if (userId && String(offer.toUserId || '') === String(userId)) return true;
          if (username && String(offer.toUsername || '') === String(username)) return true;
          return false;
        });

        if (offersForUser.length) {
          io.to(socket.id).emit('gameTradeOffersSync', { offers: offersForUser });
        }
      } catch (err) {
        console.error('joinGameRoom error:', err);
      }
    });

    socket.on('rollDice', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room) return;

        await ensureGame(room);

        if (!room.game || room.game.status !== 'playing') {
          emitGameError(socket.id, 'Игра ещё не началась или уже завершена');
          return;
        }

        if (!room.game.players || room.game.players.length === 0) return;

        if (room.game.pendingAction) {
          emitGameError(socket.id, 'Сначала завершите текущее действие');
          return;
        }

        if (room.game.auctionState?.active) {
          emitGameError(socket.id, 'Сначала завершите аукцион');
          return;
        }

        const game = room.game;
        const current = game.players[game.turnIndex];
        if (!current || current.bankrupt) return;

        const currentIndex = getPlayerIndexByIdentity(game, {
          userId,
          username,
          socketId: socket.id
        });

        if (currentIndex === -1 || currentIndex !== game.turnIndex) {
          emitGameError(socket.id, `Сейчас не ваш ход. Ход игрока: ${current.username || 'неизвестно'}`);
          return;
        }

        current.socketId = socket.id;

        processMortgageTurnExpiryForPlayer(room, current);

        if (current.inJail) {
          if (current.jailTurns > 0) {
            current.jailTurns -= 1;
            emitGameLog(room._id.toString(), `${current.username} пропускает ход в тюрьме`);
            if (current.jailTurns <= 0) current.inJail = false;

            advanceTurn(game);
            room.markModified('game');
            await room.save();
            emitGameStateToRoom(room);
            return;
          } else {
            current.inJail = false;
          }
        }

        const dice1 = Math.floor(Math.random() * 6) + 1;
        const dice2 = Math.floor(Math.random() * 6) + 1;
        const steps = dice1 + dice2;

        const oldPos = Number(current.position || 0);
        let nextPos = oldPos + steps;

        if (nextPos >= BOARD_SIZE) {
          nextPos %= BOARD_SIZE;
          current.money += START_REWARD;
          game.totalRounds += 1;
          emitGameLog(room._id.toString(), `${current.username} прошёл START и получил $${START_REWARD}`);
        }

        current.position = nextPos;
        game.totalMoves += 1;

        io.to(room._id.toString()).emit('diceRolled', { dice1, dice2 });

        const result = await resolveLanding(room, current, socket.id);

        if (!result.waitDecision && !room.game.winnerId) {
          advanceTurn(game);
        }

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('rollDice error:', err);
      }
    });

    socket.on('buyProperty', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const pending = room.game?.pendingAction;
        if (!pending || pending.type !== 'buy') return;

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) return;

        const player = room.game.players[playerIndex];
        if (String(player.userId || '') !== String(pending.userId || '')) return;

        const cell = getBoardCell(room.game, pending.position);
        if (!cell || cell.ownerId) {
          room.game.pendingAction = null;
          room.markModified('game');
          await room.save();
          emitGameStateToRoom(room);
          return;
        }

        if (player.money < Number(cell.price || 0)) {
          emitGameError(socket.id, 'Недостаточно денег для покупки');
          emitGameLog(room._id.toString(), `${player.username} не смог купить "${cell.title}"`);
          room.game.pendingAction = null;
          if (!room.game.winnerId) advanceTurn(room.game);
          room.markModified('game');
          await room.save();
          emitGameStateToRoom(room);
          return;
        }

        player.money -= Number(cell.price || 0);
        cell.ownerId = player.userId;
        cell.ownerColor = player.color || null;
        cell.houseLevel = 0;
        cell.mortgaged = false;
        cell.mortgageTurnsLeft = 0;

        room.game.pendingAction = null;
        emitGameLog(room._id.toString(), `${player.username} купил "${cell.title}" за $${cell.price}`);

        if (!room.game.winnerId) advanceTurn(room.game);

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('buyProperty error:', err);
      }
    });

    socket.on('declineProperty', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const pending = room.game?.pendingAction;
        if (!pending || pending.type !== 'buy') return;

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) return;

        const player = room.game.players[playerIndex];
        if (String(player.userId || '') !== String(pending.userId || '')) return;

        const cell = getBoardCell(room.game, pending.position);
        if (!cell || cell.ownerId) {
          room.game.pendingAction = null;
          room.markModified('game');
          await room.save();
          emitGameStateToRoom(room);
          return;
        }

        emitGameLog(room._id.toString(), `${player.username} отказался покупать "${pending.title}"`);

// ищем следующего игрока
const nextPlayers = room.game.players.filter(
  p => !p.bankrupt && String(p.userId) !== String(player.userId)
);

if (nextPlayers.length === 1) {
  const nextPlayer = nextPlayers[0];

  room.game.pendingAction = {
    type: 'buy',
    userId: nextPlayer.userId,
    position: cell.pos,
    title: cell.title,
    price: cell.price
  };

  if (nextPlayer.socketId) {
    io.to(nextPlayer.socketId).emit('buyOffer', {
      roomId: room._id.toString(),
      userId: nextPlayer.userId,
      position: cell.pos,
      title: cell.title,
      price: cell.price
    });
  }

  emitGameLog(
    room._id.toString(),
    `${nextPlayer.username} может купить "${cell.title}" за $${cell.price}`
  );

} else {
  room.game.pendingAction = null;
}

room.markModified('game');
await room.save();
emitGameStateToRoom(room);

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('declineProperty error:', err);
      }
    });

    socket.on('payPendingDebt', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const pending = room.game?.pendingAction;
        if (!pending || pending.type !== 'debt') return;

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) return;

        const player = room.game.players[playerIndex];
        if (String(player.userId || '') !== String(pending.userId || '')) return;

        let debtAmount = Number(pending.amount || 0);

        if (debtAmount <= 0) {
          const cell =
            getBoardCell(room.game, pending.position) ||
            getTemplateCellByPos(pending.position);

          if (pending.reason === 'tax') {
            debtAmount = getSafeTaxAmount(cell);
          } else if (pending.reason === 'rent') {
            debtAmount = getSafeRentAmount(room.game, cell);
          }
        }

        debtAmount = Math.max(0, Number(debtAmount || 0));

        if (debtAmount <= 0) {
          emitGameError(socket.id, 'Не удалось определить сумму долга');
          return;
        }

        if (Number(player.money || 0) < debtAmount) {
          emitGameError(socket.id, `Недостаточно денег для оплаты. Нужно $${debtAmount}`);
          return;
        }

        player.money -= debtAmount;

        if (pending.creditorUserId) {
          const creditor = room.game.players.find(
            (p) => String(p.userId || '') === String(pending.creditorUserId || '')
          );

          if (creditor && !creditor.bankrupt) {
            creditor.money += debtAmount;
          }
        }

        emitGameLog(
          room._id.toString(),
          `${player.username} оплатил ${pending.reason === 'rent' ? 'аренду' : pending.reason === 'tax' ? 'налог' : 'долг'} $${debtAmount}`
        );

        room.game.pendingAction = null;

        if (!room.game.winnerId) {
          advanceTurn(room.game);
        }

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('payPendingDebt error:', err);
        emitGameError(socket.id, 'Ошибка при оплате долга');
      }
    });

    socket.on('mortgageProperty', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const position = Number(payload.position);

        if (!roomId || !Number.isFinite(position)) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        if (room.game.auctionState?.active) {
          emitGameError(socket.id, 'Нельзя закладывать поле во время аукциона');
          return;
        }

        if (
          room.game.pendingAction &&
          !(
            room.game.pendingAction.type === 'debt' &&
            String(room.game.pendingAction.userId || '') === String(userId || '')
          )
        ) {
          emitGameError(socket.id, 'Сначала завершите текущее действие');
          return;
        }

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) {
          emitGameError(socket.id, 'Игрок не найден');
          return;
        }

        const player = room.game.players[playerIndex];
        const cell = getBoardCell(room.game, position);

        if (!cell || cell.type !== 'property') {
          emitGameError(socket.id, 'Эту клетку нельзя заложить');
          return;
        }

        if (String(cell.ownerId || '') !== String(player.userId || '')) {
          emitGameError(socket.id, 'Вы не владеете этим полем');
          return;
        }

        if (cell.mortgaged) {
          emitGameError(socket.id, 'Поле уже заложено');
          return;
        }

        if (Number(cell.houseLevel || 0) > 0) {
          emitGameError(socket.id, 'Нельзя заложить поле с филиалами');
          return;
        }

        const mortgagePrice = Number(cell.mortgagePrice || 0);
        if (mortgagePrice <= 0) {
          emitGameError(socket.id, 'У поля не настроена сумма залога');
          return;
        }

        player.money += mortgagePrice;
        cell.mortgaged = true;
        cell.mortgageTurnsLeft = MORTGAGE_TURNS_LIMIT;

        emitGameLog(
          room._id.toString(),
          `${player.username} заложил поле "${cell.title}" и получил $${mortgagePrice}. На выкуп есть ${MORTGAGE_TURNS_LIMIT} ходов.`
        );

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('mortgageProperty error:', err);
        emitGameError(socket.id, 'Ошибка при залоге поля');
      }
    });

    socket.on('redeemMortgagedProperty', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const position = Number(payload.position);

        if (!roomId || !Number.isFinite(position)) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) {
          emitGameError(socket.id, 'Игрок не найден');
          return;
        }

        const player = room.game.players[playerIndex];
        const cell = getBoardCell(room.game, position);

        if (!cell || cell.type !== 'property') {
          emitGameError(socket.id, 'Эту клетку нельзя выкупить');
          return;
        }

        if (String(cell.ownerId || '') !== String(player.userId || '')) {
          emitGameError(socket.id, 'Вы не владеете этим полем');
          return;
        }

        if (!cell.mortgaged) {
          emitGameError(socket.id, 'Поле не находится в залоге');
          return;
        }

        const redeemPrice = Number(cell.redeemPrice || 0);
        if (redeemPrice <= 0) {
          emitGameError(socket.id, 'У поля не настроена сумма выкупа');
          return;
        }

        if (Number(player.money || 0) < redeemPrice) {
          emitGameError(socket.id, `Не хватает денег для выкупа. Нужно $${redeemPrice}`);
          return;
        }

        player.money -= redeemPrice;
        cell.mortgaged = false;
        cell.mortgageTurnsLeft = 0;

        emitGameLog(
          room._id.toString(),
          `${player.username} выкупил поле "${cell.title}" за $${redeemPrice}`
        );

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('redeemMortgagedProperty error:', err);
        emitGameError(socket.id, 'Ошибка при выкупе поля');
      }
    });

    socket.on('sellHouse', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const position = Number(payload.position);

        if (!roomId || !Number.isFinite(position)) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) {
          emitGameError(socket.id, 'Игрок не найден');
          return;
        }

        const player = room.game.players[playerIndex];
        const cell = getBoardCell(room.game, position);

        if (!cell || cell.type !== 'property') {
          emitGameError(socket.id, 'Эта клетка не подходит для продажи домика');
          return;
        }

        if (String(cell.ownerId || '') !== String(player.userId || '')) {
          emitGameError(socket.id, 'Вы не владеете этой монополией');
          return;
        }

        if (cell.mortgaged) {
          emitGameError(socket.id, 'На заложенном поле нет активных филиалов');
          return;
        }

        const currentLevel = Number(cell.houseLevel || 0);
        if (currentLevel <= 0) {
          emitGameError(socket.id, 'На этом поле нет домиков для продажи');
          return;
        }

        const sellValue = roundTo50(Number(cell.houseCost || 0) * 0.5);
        if (sellValue <= 0) {
          emitGameError(socket.id, 'У поля не настроена цена продажи домика');
          return;
        }

        cell.houseLevel = currentLevel - 1;
        player.money += sellValue;

        emitGameLog(
          room._id.toString(),
          `${player.username} продал домик на "${cell.title}" и получил $${sellValue}`
        );

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('sellHouse error:', err);
        emitGameError(socket.id, 'Ошибка при продаже домика');
      }
    });

    socket.on('buildHouse', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const position = Number(payload.position);

        if (!roomId || !Number.isFinite(position)) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        if (room.game.pendingAction) {
          emitGameError(socket.id, 'Сначала завершите текущее действие');
          return;
        }

        if (room.game.auctionState?.active) {
          emitGameError(socket.id, 'Нельзя строить во время аукциона');
          return;
        }

        const builderIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (builderIndex === -1) {
          emitGameError(socket.id, 'Игрок не найден');
          return;
        }

        const builder = room.game.players[builderIndex];
        if (!builder || builder.bankrupt) {
          emitGameError(socket.id, 'Нельзя строить этим игроком');
          return;
        }

        const cell = getBoardCell(room.game, position);

        if (!cell || cell.type !== 'property') {
          emitGameError(socket.id, 'Эта клетка не подходит для строительства');
          return;
        }

        if (String(cell.ownerId || '') !== String(builder.userId || '')) {
          emitGameError(socket.id, 'Вы не владеете этой монополией');
          return;
        }

        if (cell.mortgaged) {
          emitGameError(socket.id, 'Нельзя строить на заложенном поле');
          return;
        }

        if (!playerOwnsFullGroup(room.game, builder.userId, cell)) {
          emitGameError(socket.id, 'Нужно собрать всю монополию одного цвета');
          return;
        }

        const currentLevel = Number(cell.houseLevel || 0);
        if (currentLevel >= 5) {
          emitGameError(socket.id, 'На этом поле уже максимум филиалов');
          return;
        }

        const buildCost = Number(cell.houseCost || 0);
        if (buildCost <= 0) {
          emitGameError(socket.id, 'У поля не настроена стоимость строительства');
          return;
        }

        if (Number(builder.money || 0) < buildCost) {
          emitGameError(socket.id, `Не хватает денег. Нужно $${buildCost}`);
          return;
        }

        cell.houseLevel = currentLevel + 1;
        builder.money -= buildCost;

        emitGameLog(
          room._id.toString(),
          `${builder.username} построил филиал на "${cell.title}" до уровня ${cell.houseLevel} за $${buildCost}`
        );

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('buildHouse error:', err);
        emitGameError(socket.id, 'Ошибка при строительстве');
      }
    });

    socket.on('placeAuctionBid', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const bidAmount = Number(payload.bidAmount || 0);

        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const auction = room.game?.auctionState;
        if (!auction || !auction.active) {
          emitGameError(socket.id, 'Аукцион не активен');
          return;
        }

        const player = getPlayerByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (!player || player.bankrupt) return;

        const participant = getAuctionParticipant(auction, userId, username, socket.id);
        if (!participant) {
          emitGameError(socket.id, 'Вы не участвуете в аукционе');
          return;
        }

        if (participant.passed) {
          emitGameError(socket.id, 'Вы уже отказались от аукциона');
          return;
        }

        const minBid = auction.leaderUserId
          ? Number(auction.currentBid || 0) + 100
          : Number(auction.startPrice || 0);

        if (!Number.isFinite(bidAmount) || bidAmount < minBid) {
          emitGameError(socket.id, `Минимальная ставка: $${minBid}`);
          return;
        }

        if (Number(player.money || 0) < bidAmount) {
          emitGameError(socket.id, 'Недостаточно денег для этой ставки');
          return;
        }

        participant.passed = false;
        auction.currentBid = bidAmount;
        auction.leaderUserId = player.userId;
        auction.leaderUsername = player.username;

        emitGameLog(room._id.toString(), `${player.username} сделал ставку $${bidAmount} на аукционе "${auction.title}"`);

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('placeAuctionBid error:', err);
      }
    });

    socket.on('passAuction', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);

        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const auction = room.game?.auctionState;
        if (!auction || !auction.active) {
          emitGameError(socket.id, 'Аукцион не активен');
          return;
        }

        const player = getPlayerByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (!player || player.bankrupt) return;

        const participant = getAuctionParticipant(auction, userId, username, socket.id);
        if (!participant) {
          emitGameError(socket.id, 'Вы не участвуете в аукционе');
          return;
        }

        if (participant.passed) return;

        participant.passed = true;

        emitGameLog(room._id.toString(), `${player.username} отказался от аукциона "${auction.title}"`);

        room.markModified('game');
        await room.save();

        const finished = await resolveAuctionIfFinished(room);
        if (!finished) {
          emitGameStateToRoom(room);
        }
      } catch (err) {
        console.error('passAuction error:', err);
      }
    });

    socket.on('sendTradeOffer', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        const fromUserId = String(payload.fromUserId || '');
        const fromUsername = String(payload.fromUsername || '');
        const toUserId = String(payload.toUserId || '');
        const toUsername = String(payload.toUsername || '');

        const myPropertyPositions = Array.isArray(payload.myPropertyPositions)
          ? payload.myPropertyPositions.map(Number).filter(Number.isFinite)
          : [];

        const targetPropertyPositions = Array.isArray(payload.targetPropertyPositions)
          ? payload.targetPropertyPositions.map(Number).filter(Number.isFinite)
          : [];

        const myMoney = Math.max(0, Number(payload.myMoney || 0));
        const targetMoney = Math.max(0, Number(payload.targetMoney || 0));

        const sender = getPlayerByIdentity(room.game, {
          userId: fromUserId,
          username: fromUsername,
          socketId: socket.id
        });

        const target = getPlayerByIdentity(room.game, {
          userId: toUserId,
          username: toUsername,
          socketId: null
        });

        if (!sender || !target) {
          emitGameError(socket.id, 'Игрок для обмена не найден');
          return;
        }

        if (sender.bankrupt || target.bankrupt) {
          emitGameError(socket.id, 'Нельзя обмениваться с банкротом');
          return;
        }

        if (String(sender.userId || '') === String(target.userId || '')) {
          emitGameError(socket.id, 'Нельзя обмениваться с самим собой');
          return;
        }

        if (
          myPropertyPositions.length === 0 &&
          targetPropertyPositions.length === 0 &&
          myMoney <= 0 &&
          targetMoney <= 0
        ) {
          emitGameError(socket.id, 'Сделка пустая');
          return;
        }

        if (Number(sender.money || 0) < myMoney) {
          emitGameError(socket.id, 'У тебя недостаточно денег для этой сделки');
          return;
        }

        if (Number(target.money || 0) < targetMoney) {
          emitGameError(socket.id, 'У соперника недостаточно денег для этой сделки');
          return;
        }

        const myCells = getBoardCells(room.game, myPropertyPositions);
        const targetCells = getBoardCells(room.game, targetPropertyPositions);

        if (myCells.length !== myPropertyPositions.length) {
          emitGameError(socket.id, 'Одна из твоих монополий не найдена');
          return;
        }

        if (targetCells.length !== targetPropertyPositions.length) {
          emitGameError(socket.id, 'Одна из монополий соперника не найдена');
          return;
        }

        const senderOwnsAll = myCells.every((cell) =>
          cell.type === 'property' && String(cell.ownerId || '') === String(sender.userId || '')
        );
        if (!senderOwnsAll) {
          emitGameError(socket.id, 'Ты не владеешь одной из выбранных монополий');
          return;
        }

        const targetOwnsAll = targetCells.every((cell) =>
          cell.type === 'property' && String(cell.ownerId || '') === String(target.userId || '')
        );
        if (!targetOwnsAll) {
          emitGameError(socket.id, 'Соперник уже не владеет одной из выбранных монополий');
          return;
        }

        const offerId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const offer = {
          offerId,
          fromUserId: sender.userId,
          fromUsername: sender.username,
          toUserId: target.userId,
          toUsername: target.username,
          fromPropertyPositions: myPropertyPositions,
          fromPropertyTitles: myCells.map((cell) => cell.title),
          toPropertyPositions: targetPropertyPositions,
          toPropertyTitles: targetCells.map((cell) => cell.title),
          fromMoney: myMoney,
          toMoney: targetMoney,
          createdAt: new Date().toISOString()
        };

        room.game.tradeOffers.push(offer);
        room.markModified('game');
        await room.save();

        emitGameLog(room._id.toString(), `${sender.username} отправил сделку игроку ${target.username}`);

        const targetSocketIds = findSocketIdsForIdentity(room, {
          userId: target.userId,
          username: target.username
        });

        if (targetSocketIds.length) {
          targetSocketIds.forEach((id) => io.to(id).emit('gameTradeOffer', offer));
        }

        const senderSocketIds = findSocketIdsForIdentity(room, {
          userId: sender.userId,
          username: sender.username
        });

        if (senderSocketIds.length) {
          senderSocketIds.forEach((id) => io.to(id).emit('gameLog', {
            text: `Сделка отправлена игроку ${target.username}`
          }));
        }

        emitGameStateToRoom(room);
      } catch (err) {
        console.error('sendTradeOffer error:', err);
      }
    });

    socket.on('acceptTradeOffer', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const offerId = String(payload.offerId || '');

        const accepter = getPlayerByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (!accepter) {
          emitGameError(socket.id, 'Игрок не найден для подтверждения сделки');
          return;
        }

        const offerIndex = (room.game.tradeOffers || []).findIndex(
          (offer) => String(offer.offerId || '') === offerId
        );

        if (offerIndex === -1) {
          emitGameError(socket.id, 'Сделка уже неактуальна');
          return;
        }

        const offer = room.game.tradeOffers[offerIndex];

        if (
          String(offer.toUserId || '') !== String(accepter.userId || '') &&
          String(offer.toUsername || '') !== String(accepter.username || '')
        ) {
          emitGameError(socket.id, 'Эта сделка адресована не тебе');
          return;
        }

        const senderIndex = room.game.players.findIndex(
          (p) => String(p.userId || '') === String(offer.fromUserId || '')
        );
        const targetIndex = room.game.players.findIndex(
          (p) => String(p.userId || '') === String(offer.toUserId || '')
        );

        if (senderIndex === -1 || targetIndex === -1) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'Один из игроков в сделке не найден');
          emitGameStateToRoom(room);
          return;
        }

        const sender = room.game.players[senderIndex];
        const target = room.game.players[targetIndex];

        if (sender.bankrupt || target.bankrupt) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'Один из игроков уже банкрот');
          emitGameStateToRoom(room);
          return;
        }

        const senderPositions = Array.isArray(offer.fromPropertyPositions) ? offer.fromPropertyPositions.map(Number) : [];
        const targetPositions = Array.isArray(offer.toPropertyPositions) ? offer.toPropertyPositions.map(Number) : [];

        const senderCells = getBoardCells(room.game, senderPositions);
        const targetCells = getBoardCells(room.game, targetPositions);

        if (senderCells.length !== senderPositions.length || targetCells.length !== targetPositions.length) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'Одна из монополий в сделке больше не существует');
          emitGameStateToRoom(room);
          return;
        }

        const senderOwnsAll = senderCells.every((cell) => String(cell.ownerId || '') === String(sender.userId || ''));
        const targetOwnsAll = targetCells.every((cell) => String(cell.ownerId || '') === String(target.userId || ''));

        if (!senderOwnsAll || !targetOwnsAll) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'Один из игроков уже не владеет нужными монополиями');
          emitGameStateToRoom(room);
          return;
        }

        const fromMoney = Number(offer.fromMoney || 0);
        const toMoney = Number(offer.toMoney || 0);

        if (Number(sender.money || 0) < fromMoney) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'У отправителя уже не хватает денег');
          emitGameStateToRoom(room);
          return;
        }

        if (Number(target.money || 0) < toMoney) {
          room.game.tradeOffers.splice(offerIndex, 1);
          room.markModified('game');
          await room.save();
          emitGameError(socket.id, 'У получателя уже не хватает денег');
          emitGameStateToRoom(room);
          return;
        }

        senderCells.forEach((cell) => {
          cell.ownerId = target.userId;
          cell.ownerColor = target.color || null;
          cell.mortgageTurnsLeft = Number(cell.mortgageTurnsLeft || 0);
        });

        targetCells.forEach((cell) => {
          cell.ownerId = sender.userId;
          cell.ownerColor = sender.color || null;
          cell.mortgageTurnsLeft = Number(cell.mortgageTurnsLeft || 0);
        });

        sender.money = Number(sender.money || 0) - fromMoney + toMoney;
        target.money = Number(target.money || 0) - toMoney + fromMoney;

        room.game.tradeOffers.splice(offerIndex, 1);

        room.markModified('game.players');
        room.markModified('game.board');
        room.markModified('game.tradeOffers');
        room.markModified('game');

        await room.save();

        emitGameLog(
          room._id.toString(),
          `Сделка выполнена между ${sender.username} и ${target.username}`
        );

        emitGameStateToRoom(room);
      } catch (err) {
        console.error('acceptTradeOffer error:', err);
        emitGameError(socket.id, 'Ошибка при подтверждении сделки');
      }
    });

    socket.on('declineTradeOffer', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);
        const offerId = String(payload.offerId || '');

        const player = getPlayerByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (!player) return;

        const offerIndex = (room.game.tradeOffers || []).findIndex(
          (offer) => String(offer.offerId || '') === offerId
        );

        if (offerIndex === -1) {
          emitGameError(socket.id, 'Сделка уже неактуальна');
          return;
        }

        const offer = room.game.tradeOffers[offerIndex];

        if (
          String(offer.toUserId || '') !== String(player.userId || '') &&
          String(offer.toUsername || '') !== String(player.username || '')
        ) {
          emitGameError(socket.id, 'Эта сделка адресована не тебе');
          return;
        }

        room.game.tradeOffers.splice(offerIndex, 1);

        emitGameLog(
          room._id.toString(),
          `${player.username} отклонил сделку от ${offer.fromUsername}`
        );

        room.markModified('game');
        await room.save();
        emitGameStateToRoom(room);
      } catch (err) {
        console.error('declineTradeOffer error:', err);
      }
    });

    socket.on('surrenderGame', async (payload) => {
      try {
        const roomId = getRoomIdFromPayload(payload);
        const userId = getUserIdFromPayload(payload);
        const username = getUsernameFromPayload(payload);

        if (!roomId) return;

        const room = await Room.findById(roomId);
        if (!room || room.game?.status !== 'playing') return;

        await ensureGame(room);

        if (room.game?.winnerId || room.game?.status === 'finished') {
          emitGameError(socket.id, 'Игра уже завершена');
          return;
        }

        const playerIndex = getPlayerIndexByIdentity(room.game, {
          userId,
          username,
          socketId: socket.id
        });

        if (playerIndex === -1) {
          emitGameError(socket.id, 'Игрок не найден');
          return;
        }

        const player = room.game.players[playerIndex];
        if (!player || player.bankrupt) {
          emitGameError(socket.id, 'Игрок уже выбыл из игры');
          return;
        }

        const wasCurrentTurn = playerIndex === Number(room.game.turnIndex || 0);
        const auctionChanged = removePlayerFromAuction(room.game, player);

        await bankruptPlayer(room, player, 'сдался');

        if (!room.game.winnerId && wasCurrentTurn) {
          advanceTurn(room.game);
        }

        room.markModified('game');
        await room.save();

        if (!room.game.winnerId && auctionChanged && room.game.auctionState?.active) {
          const finished = await resolveAuctionIfFinished(room);
          if (!finished) emitGameStateToRoom(room);
        } else {
          emitGameStateToRoom(room);
        }
      } catch (err) {
        console.error('surrenderGame error:', err);
        emitGameError(socket.id, 'Ошибка при попытке сдаться');
      }
    });

    socket.on('deleteRoom', async (payload) => {
      const roomId = getRoomIdFromPayload(payload);
      const userId = getUserIdFromPayload(payload);
      if (!roomId) return;

      const room = await Room.findById(roomId);
      if (!room) return;

      const isCreator =
        (userId && room.creator?.userId && String(room.creator.userId) === String(userId)) ||
        (room.creator?.socketId === socket.id);

      if (!isCreator) return;

      await Room.findByIdAndDelete(roomId);
      io.emit('roomsList', await Room.find());
    });

    socket.on('disconnect', async () => {
      const rooms = await Room.find();

      for (const room of rooms) {
        let changed = false;

        if (room.players?.length) {
          room.players = room.players.map((p) => {
            if (p.socketId === socket.id) {
              changed = true;
              return { ...clonePlayer(p), socketId: null };
            }
            return p;
          });
        }

        if (room.game?.players?.length) {
          room.game.players = room.game.players.map((p) => {
            if (p.socketId === socket.id) {
              changed = true;
              return { ...clonePlayer(p), socketId: null };
            }
            return p;
          });
        }

        if (room.game?.auctionState?.participants?.length) {
          room.game.auctionState.participants = room.game.auctionState.participants.map((p) => {
            if (p.socketId === socket.id) {
              changed = true;
              return { ...p, socketId: null };
            }
            return p;
          });
        }

        if (changed) {
          room.markModified('players');
          room.markModified('game');
          await room.save();
        }
      }

      io.emit('roomsList', await Room.find());
    });

    function rebindPlayerSockets(roomDoc, userId, username) {
      let changed = false;

      if (roomDoc.players?.length) {
        roomDoc.players = roomDoc.players.map((p) => {
          const byUserId = userId && p.userId && String(p.userId) === String(userId);
          const byUsername = username && p.username && String(p.username) === String(username);

          if (byUserId || byUsername) {
            changed = true;
            return { ...clonePlayer(p), socketId: socket.id };
          }

          return p;
        });
      }

      if (roomDoc.game?.players?.length) {
        roomDoc.game.players = roomDoc.game.players.map((p) => {
          const byUserId = userId && p.userId && String(p.userId) === String(userId);
          const byUsername = username && p.username && String(p.username) === String(username);

          if (byUserId || byUsername) {
            changed = true;
            return { ...clonePlayer(p), socketId: socket.id };
          }

          return p;
        });
      }

      return changed;
    }

    function findSocketIdsForIdentity(room, identity) {
      const ids = new Set();

      for (const p of (room.players || [])) {
        if (
          (identity.userId && p.userId && String(p.userId) === String(identity.userId)) ||
          (identity.username && p.username && String(p.username) === String(identity.username))
        ) {
          if (p.socketId) ids.add(p.socketId);
        }
      }

      for (const p of (room.game?.players || [])) {
        if (
          (identity.userId && p.userId && String(p.userId) === String(identity.userId)) ||
          (identity.username && p.username && String(p.username) === String(identity.username))
        ) {
          if (p.socketId) ids.add(p.socketId);
        }
      }

      return [...ids];
    }
  });
};