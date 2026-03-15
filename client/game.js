// scripts/game.js
const socket = io();

const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get("room");

const token = localStorage.getItem("token");
const me = JSON.parse(localStorage.getItem("user") || "null");

if (!token || !me || !roomId) {
  window.location.href = "login.html";
}

// ===== UI refs =====
const monoBoard = document.getElementById("monoBoard");     // поле
const tokensLayer = document.getElementById("tokens");      // слой фишек

const playersList = document.getElementById("playersList");
const rollBtn = document.getElementById("rollDice");
const diceResult = document.getElementById("diceResult");

const modeLabel = document.getElementById("modeLabel");
const gameTimeEl = document.getElementById("gameTime");
const totalMovesEl = document.getElementById("totalMoves");
const totalRoundsEl = document.getElementById("totalRounds");
const turnHintEl = document.getElementById("turnHint");

// ===== State =====
let lastState = null;
let timerInterval = null;

/* =========================================================
   BOARD: Monopoly-shape (13x13)
   - corners: 2x2
   - top/bottom edge cells: 2x1 (вертикальные прямоугольники)
   - left/right edge cells: 1x2 (горизонтальные прямоугольники)
   - total perimeter cells: 40 positions (0..39)
   START = pos 0 (нижний правый угол), далее по часовой
========================================================= */

const GRID_SIZE = 13;
const PERIMETER = 40;

// Возвращает placement для CSS Grid: стартовая строка/колонка + span
function indexToGrid(pos) {
  // углы (2x2)
  if (pos === 0)  return { rs: 12, cs: 12, rspan: 2, cspan: 2 }; // bottom-right
  if (pos === 10) return { rs: 12, cs: 1,  rspan: 2, cspan: 2 }; // bottom-left
  if (pos === 20) return { rs: 1,  cs: 1,  rspan: 2, cspan: 2 }; // top-left
  if (pos === 30) return { rs: 1,  cs: 12, rspan: 2, cspan: 2 }; // top-right

  // низ: pos 1..9 справа->влево (2x1), cols 11..3
  if (pos >= 1 && pos <= 9) {
    const col = 12 - pos; // 1->11 ... 9->3
    return { rs: 12, cs: col, rspan: 2, cspan: 1 };
  }

  // лево: pos 11..19 снизу->вверх (1x2), rows 11..3
  if (pos >= 11 && pos <= 19) {
    const row = 12 - (pos - 10); // 11->11 ... 19->3
    return { rs: row, cs: 1, rspan: 1, cspan: 2 };
  }

  // верх: pos 21..29 слева->вправо (2x1), cols 3..11
  if (pos >= 21 && pos <= 29) {
    const col = pos - 18; // 21->3 ... 29->11
    return { rs: 1, cs: col, rspan: 2, cspan: 1 };
  }

  // право: pos 31..39 сверху->вниз (1x2), rows 3..11
  const row = pos - 28; // 31->3 ... 39->11
  return { rs: row, cs: 12, rspan: 1, cspan: 2 };
}

function getDefaultCellTitle(pos) {
  if (pos === 0) return "START";
  if (pos === 10) return "JAIL";
  if (pos === 20) return "FREE";
  if (pos === 30) return "GO TO";
  return `Поле ${pos}`;
}

function buildBoard() {
  if (!monoBoard) return;

  monoBoard.innerHTML = "";

  // Центр (9x9 зона внутри рамки 2 клетки толщиной)
  const center = document.createElement("div");
  center.className = "mono-center";
  // центр: rows 3..11, cols 3..11 (включительно) => 3 / 12
  center.style.gridRow = "3 / 12";
  center.style.gridColumn = "3 / 12";
  monoBoard.appendChild(center);

  for (let pos = 0; pos < PERIMETER; pos++) {
    const cell = document.createElement("div");
    cell.className = "mono-cell";
    cell.dataset.pos = String(pos);

    // углы
    if (pos === 0 || pos === 10 || pos === 20 || pos === 30) {
      cell.classList.add("corner");
    }

    const g = indexToGrid(pos);
    cell.style.gridRow = `${g.rs} / span ${g.rspan}`;
    cell.style.gridColumn = `${g.cs} / span ${g.cspan}`;

    // Контент клетки — зоны под твои данные
    const content = document.createElement("div");
    content.className = "mono-content";

    const title = document.createElement("div");
    title.className = "mono-title";
    title.textContent = getDefaultCellTitle(pos);

    const imgBox = document.createElement("div");
    imgBox.className = "mono-image";
    imgBox.textContent = "LOGO / IMAGE";

    const meta = document.createElement("div");
    meta.className = "mono-meta";
    meta.textContent = `#${pos}`;

    content.appendChild(title);
    content.appendChild(imgBox);
    content.appendChild(meta);

    cell.appendChild(content);
    monoBoard.appendChild(cell);
  }
}

// массовая замена названий/картинок/меты
window.setBoardCells = function setBoardCells(newCells = []) {
  for (let pos = 0; pos < PERIMETER; pos++) {
    const cell = monoBoard?.querySelector(`.mono-cell[data-pos="${pos}"]`);
    if (!cell) continue;

    const data = newCells[pos];
    if (!data) continue;

    const titleEl = cell.querySelector(".mono-title");
    const imgBox = cell.querySelector(".mono-image");
    const metaEl = cell.querySelector(".mono-meta");

    if (titleEl && data.title != null) titleEl.textContent = data.title;
    if (metaEl && data.meta != null) metaEl.textContent = data.meta;

    if (imgBox && data.img) {
      imgBox.innerHTML = "";
      const img = document.createElement("img");
      img.src = data.img;
      img.alt = data.title || "";
      img.style.maxWidth = "100%";
      img.style.maxHeight = "100%";
      img.style.objectFit = "contain";
      imgBox.appendChild(img);
    }
  }
};

// =========================
// Таймер
// =========================
function startTimer(startedAt) {
  if (timerInterval) clearInterval(timerInterval);

  if (!gameTimeEl) return;

  if (!startedAt) {
    gameTimeEl.textContent = "00:00";
    return;
  }

  const startMs = new Date(startedAt).getTime();

  const tick = () => {
    const diff = Math.max(0, Date.now() - startMs);
    const totalSec = Math.floor(diff / 1000);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");
    gameTimeEl.textContent = `${mm}:${ss}`;
  };

  tick();
  timerInterval = setInterval(tick, 1000);
}

// =========================
// Рендер игроков слева
// =========================
function renderPlayers(players, turnIndex) {
  if (!playersList) return;
  playersList.innerHTML = "";

  players.forEach((p, idx) => {
    const card = document.createElement("div");
    card.className = "player-card";

    const img = document.createElement("img");
    img.className = "avatar";
    img.src = p.avatar || "/uploads/avatars/default.png";

    const meta = document.createElement("div");
    meta.className = "player-meta";

    const name = document.createElement("div");
    name.className = "player-name";
    name.textContent = p.username || "Игрок";

    const money = document.createElement("div");
    money.className = "player-money";
    money.textContent = `$${p.money ?? 1500}`;

    meta.appendChild(name);
    meta.appendChild(money);

    const badge = document.createElement("div");
    badge.className = "player-badge";
    badge.style.background = p.color || "#58a6ff";

    card.appendChild(img);
    card.appendChild(meta);
    card.appendChild(badge);

    if (idx === turnIndex) {
      card.style.outline = "2px solid #58a6ff";
    }

    playersList.appendChild(card);
  });
}

// =========================
// Токены на поле (по data-pos)
// =========================
function renderTokens(players) {
  if (!tokensLayer || !monoBoard) return;

  tokensLayer.innerHTML = "";

  const boardRect = monoBoard.getBoundingClientRect();

  players.forEach((p, idx) => {
    const pos = Number(p.position ?? 0);
    const cell = monoBoard.querySelector(`.mono-cell[data-pos="${pos}"]`);
    if (!cell) return;

    const rect = cell.getBoundingClientRect();

    const cx = rect.left - boardRect.left + rect.width / 2;
    const cy = rect.top - boardRect.top + rect.height / 2;

    const token = document.createElement("div");
    token.className = "token";
    token.style.background = p.color || "#58a6ff";

    // небольшой сдвиг чтобы несколько фишек не лежали идеально друг на друге
    const offsetX = (idx % 2) * 10 - 5;
    const offsetY = (Math.floor(idx / 2) % 2) * 10 - 5;

    token.style.left = `${cx + offsetX}px`;
    token.style.top = `${cy + offsetY}px`;

    tokensLayer.appendChild(token);
  });
}

// =========================
// Кто ходит + кнопка + подсказка
// =========================
function updateTurnInfo(state) {
  const current = state.players?.[state.turnIndex] || null;
  const currentName = current?.username || "—";

  if (turnHintEl) {
    turnHintEl.textContent = current ? `Сейчас ход: ${currentName}` : "Загрузка...";
  }

  const isMyTurn = Boolean(current?.socketId && current.socketId === socket.id);
  if (rollBtn) rollBtn.disabled = !isMyTurn;
}

// =========================
// SOCKET: join game room
// =========================
socket.emit("joinGameRoom", roomId);

// =========================
// SOCKET: game state
// =========================
socket.on("gameState", (state) => {
  lastState = state;

  if (modeLabel) modeLabel.textContent = state.mode || "—";
  if (totalMovesEl) totalMovesEl.textContent = String(state.totalMoves || 0);
  if (totalRoundsEl) totalRoundsEl.textContent = String(state.totalRounds || 0);

  startTimer(state.startedAt);

  renderPlayers(state.players || [], state.turnIndex || 0);
  renderTokens(state.players || []);

  updateTurnInfo(state);
});

// =========================
// SOCKET: dice rolled
// =========================
socket.on("diceRolled", ({ dice1, dice2, passedStart }) => {
  if (diceResult) diceResult.textContent = `🎲 ${dice1} + ${dice2} = ${dice1 + dice2}`;
});

// =========================
// BUTTON: roll dice
// =========================
if (rollBtn) {
  rollBtn.addEventListener("click", () => {
    socket.emit("rollDice", roomId);
  });
}

// =========================
// INIT
// =========================
buildBoard();

window.addEventListener("resize", () => {
  if (lastState?.players) renderTokens(lastState.players);
});
