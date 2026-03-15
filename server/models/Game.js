const mongoose = require('mongoose');

const gameSchema = new mongoose.Schema({
  gameId: { type: String, unique: true },
  players: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  state: { type: Object, default: {} }, // Состояние игры: позиции, свойства, деньги и т.д.
  currentTurn: { type: Number, default: 0 },
  status: { type: String, default: 'waiting' }, // waiting, playing, finished
});

module.exports = mongoose.model('Game', gameSchema);