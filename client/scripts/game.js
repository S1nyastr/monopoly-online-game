// client/scripts/game.js
const socket = io();

// ===== roomId with fallback =====
const urlParams = new URLSearchParams(window.location.search);
let roomId = urlParams.get("room") || urlParams.get("roomId") || "";
if (!roomId) roomId = localStorage.getItem("lastRoomId") || "";

const token = localStorage.getItem("token");
const me = JSON.parse(localStorage.getItem("user") || "null");

function parseJwtPayload(jwt) {
  try {
    if (!jwt || typeof jwt !== "string" || !jwt.includes(".")) return null;
    const base64 = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

const tokenPayload = parseJwtPayload(token);

const myUserId = String(
  me?.userId ||
  me?.id ||
  me?._id ||
  tokenPayload?.userId ||
  tokenPayload?.id ||
  tokenPayload?._id ||
  tokenPayload?.sub ||
  ""
);

const myUsername = String(
  me?.username ||
  tokenPayload?.username ||
  tokenPayload?.name ||
  ""
);

if (roomId) localStorage.setItem("lastRoomId", roomId);

if (!token || !me) window.location.href = "login.html";
if (!roomId) alert("roomId не найден. Открой игру по ссылке: game.html?room=ID");

// ===== UI refs =====
const monoBoard = document.getElementById("monoBoard");
const tokensLayer = document.getElementById("tokens");

const playersList = document.getElementById("playersList");
const rollBtn = document.getElementById("rollDice");
const diceResult = document.getElementById("diceResult");

const modeLabel = document.getElementById("modeLabel");
const gameTimeEl = document.getElementById("gameTime");
const totalMovesEl = document.getElementById("totalMoves");
const totalRoundsEl = document.getElementById("totalRounds");
const turnHintEl = document.getElementById("turnHint");

// ===== Chat / Log UI =====
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");

const chatMessages = document.getElementById("chatMessages");
const logMessages = document.getElementById("logMessages");
const backToLobbyBtn = document.getElementById("backToLobbyBtn");

// ===== Global modal / toast roots =====
const appModalRoot = document.getElementById("appModalRoot");
const gameToastStack = document.getElementById("gameToastStack");

// ===== State =====
let lastState = null;
let timerInterval = null;
let rollLocked = false;
let rollUnlockTimer = null;

let isAnimatingMove = false;
let lastDiceTotal = null;
let queuedLatestState = null;
let pendingBuyOfferData = null;
let shouldOpenBuyAfterAnimation = false;

const PERIMETER = 40;
const tokenEls = new Map();

// ===== BUY MODAL =====
let gameModalOverlay = null;
let buyTitleEl = null;
let buyPriceEl = null;
let buyConfirmBtn = null;
let buyDeclineBtn = null;

// ===== AUCTION MODAL =====
let auctionModalOverlay = null;
let auctionTitleEl = null;
let auctionPriceEl = null;
let auctionStatusEl = null;
let auctionBidInput = null;
let auctionBidBtn = null;
let auctionPassBtn = null;

// ===== PROPERTY INFO MODAL =====
let propertyInfoOverlay = null;
let propertyInfoTitleEl = null;
let propertyInfoTypeEl = null;
let propertyInfoBodyEl = null;
let propertyBuildBtn = null;
let propertyMortgageBtn = null;
let openedInfoPos = null;

// ===== TRADE MODALS =====
let tradeCreateOverlay = null;
let tradeIncomingOverlay = null;

let currentTradeTarget = null;
let selectedMyTradePositions = new Set();
let selectedTargetTradePositions = new Set();
let myTradeMoney = 0;
let targetTradeMoney = 0;

let pendingIncomingTrade = null;

// ===== CUSTOM APP MODALS =====
let activeAppModalOverlay = null;
let debtModalOverlay = null;
let debtInfoData = null;
let debtAssetsOverlay = null;
let lastStateToastKey = "";

// ===== END GAME / LEVEL / EXP =====
let endGameOverlay = null;
let expHudRoot = null;
let finishScreenShownKey = null;

const PROGRESS_STORAGE_KEY = `monopoly_progress_${myUserId || "guest"}`;
const PROGRESS_APPLIED_STORAGE_KEY = `monopoly_progress_applied_${myUserId || "guest"}`;

/* =========================================================
   APP TOASTS / CUSTOM MODALS
========================================================= */

function getToastIconByType(type) {
  if (type === "success") return "✓";
  if (type === "warning") return "!";
  if (type === "error") return "✕";
  return "i";
}

function showToast({
  type = "info",
  title = "Уведомление",
  text = "",
  duration = 3600
} = {}) {
  if (!gameToastStack) return;

  const toast = document.createElement("div");
  toast.className = `game-toast ${type}`;
  toast.innerHTML = `
    <div class="game-toast-icon">${getToastIconByType(type)}</div>
    <div class="game-toast-content">
      <div class="game-toast-title"></div>
      <div class="game-toast-text"></div>
    </div>
    <button type="button" class="game-toast-close" aria-label="Закрыть">✕</button>
  `;

  toast.querySelector(".game-toast-title").textContent = title || "Уведомление";
  toast.querySelector(".game-toast-text").textContent = text || "";

  const closeBtn = toast.querySelector(".game-toast-close");
  const removeToast = () => {
    if (!toast.parentNode) return;
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    setTimeout(() => toast.remove(), 140);
  };

  closeBtn.addEventListener("click", removeToast);
  gameToastStack.appendChild(toast);

  if (duration > 0) {
    setTimeout(removeToast, duration);
  }
}

function closeActiveAppModal() {
  if (!activeAppModalOverlay) return;
  activeAppModalOverlay.remove();
  activeAppModalOverlay = null;
}

function createAppModal({
  title = "Подтверждение",
  subtitle = "",
  body = "",
  icon = "info",
  width = "compact",
  actions = [],
  closeOnBackdrop = true
} = {}) {
  closeActiveAppModal();
  if (!appModalRoot) return null;

  const overlay = document.createElement("div");
  overlay.className = "app-modal-overlay";

  const dialog = document.createElement("div");
  dialog.className = `app-modal ${width === "wide" ? "wide" : "compact"}`;

  const subtitleHtml = subtitle
    ? `<div class="app-modal-subtitle">${subtitle}</div>`
    : "";

  const bodyHtml = typeof body === "string" ? body : "";

  dialog.innerHTML = `
    <div class="app-modal-header">
      <div class="app-modal-icon ${icon}">${icon === "danger" ? "✕" : icon === "warning" ? "!" : icon === "success" ? "✓" : "i"}</div>
      <h3>${title}</h3>
      ${subtitleHtml}
    </div>
    <div class="app-modal-body">${bodyHtml}</div>
    <div class="app-modal-actions"></div>
  `;

  const actionsWrap = dialog.querySelector(".app-modal-actions");
  actions.forEach((action) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `app-modal-btn ${action.variant || "secondary"}`;
    btn.textContent = action.label || "Ок";
    btn.disabled = Boolean(action.disabled);

    btn.addEventListener("click", async () => {
      if (action.close !== false) closeActiveAppModal();
      if (typeof action.onClick === "function") {
        await action.onClick();
      }
    });

    actionsWrap.appendChild(btn);
  });

  overlay.appendChild(dialog);

  if (closeOnBackdrop) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeActiveAppModal();
    });
  }

  appModalRoot.appendChild(overlay);
  activeAppModalOverlay = overlay;
  return overlay;
}

function openConfirmModal({
  title,
  subtitle = "",
  text = "",
  confirmText = "Подтвердить",
  cancelText = "Отмена",
  confirmVariant = "primary",
  icon = "warning",
  onConfirm
}) {
  createAppModal({
    title,
    subtitle,
    icon,
    body: `<div class="app-modal-text">${text}</div>`,
    actions: [
      {
        label: cancelText,
        variant: "secondary"
      },
      {
        label: confirmText,
        variant: confirmVariant,
        onClick: onConfirm
      }
    ]
  });
}

/* =========================================================
   LEVEL / EXP / END GAME UI
========================================================= */

function ensureProgressUiStyles() {
  if (document.getElementById("monopoly-progress-ui-styles")) return;

  const style = document.createElement("style");
  style.id = "monopoly-progress-ui-styles";
  style.textContent = `
    .exp-hud {
      position: fixed;
      left: 50%;
      bottom: 16px;
      transform: translateX(-50%);
      z-index: 1600;
      width: min(360px, calc(100vw - 28px));
      border-radius: 18px;
      padding: 14px;
      background: rgba(10, 14, 22, 0.88);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255,255,255,.08);
      box-shadow: 0 12px 40px rgba(0,0,0,.35);
      color: #f8fafc;
      pointer-events: none;
    }

    .exp-hud-top {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: center;
      margin-bottom: 10px;
    }

    .exp-hud-title {
      font-size: 13px;
      color: #94a3b8;
      margin-bottom: 4px;
    }

    .exp-hud-level {
      font-size: 22px;
      font-weight: 900;
      line-height: 1;
    }

    .exp-hud-badge {
      min-width: 66px;
      text-align: center;
      padding: 10px 12px;
      border-radius: 14px;
      background: linear-gradient(135deg, #d8ab2f 0%, #facc15 100%);
      color: #111827;
      font-weight: 900;
      box-shadow: 0 8px 24px rgba(250, 204, 21, .25);
    }

    .exp-hud-progress-wrap {
      width: 100%;
      height: 12px;
      background: rgba(255,255,255,.08);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 8px;
    }

    .exp-hud-progress-bar {
      height: 100%;
      width: 0%;
      border-radius: 999px;
      background: linear-gradient(90deg, #22c55e 0%, #84cc16 50%, #facc15 100%);
      transition: width .45s ease;
    }

    .exp-hud-meta {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      font-size: 13px;
      color: #cbd5e1;
    }

    .endgame-overlay {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: none;
      align-items: center;
      justify-content: center;
      background: rgba(5, 10, 18, 0.78);
      backdrop-filter: blur(8px);
      padding: 20px;
    }

    .endgame-overlay.show {
      display: flex;
    }

    .endgame-modal {
      width: min(560px, 100%);
      border-radius: 26px;
      padding: 28px;
      background: linear-gradient(180deg, rgba(16,23,36,.98) 0%, rgba(9,13,22,.98) 100%);
      border: 1px solid rgba(255,255,255,.08);
      box-shadow: 0 30px 80px rgba(0,0,0,.45);
      color: #f8fafc;
      text-align: center;
    }

    .endgame-icon {
      width: 84px;
      height: 84px;
      margin: 0 auto 16px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 34px;
      font-weight: 900;
      background: rgba(255,255,255,.08);
      border: 1px solid rgba(255,255,255,.08);
    }

    .endgame-icon.win {
      background: radial-gradient(circle at center, rgba(250,204,21,.35) 0%, rgba(250,204,21,.08) 70%);
      color: #facc15;
    }

    .endgame-icon.lose {
      background: radial-gradient(circle at center, rgba(239,68,68,.28) 0%, rgba(239,68,68,.08) 70%);
      color: #f87171;
    }

    .endgame-title {
      font-size: 34px;
      font-weight: 900;
      line-height: 1.05;
      margin-bottom: 8px;
    }

    .endgame-subtitle {
      font-size: 15px;
      color: #cbd5e1;
      margin-bottom: 18px;
      line-height: 1.5;
    }

    .endgame-stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 18px;
    }

    .endgame-stat {
      border-radius: 16px;
      padding: 14px 12px;
      background: rgba(255,255,255,.04);
      border: 1px solid rgba(255,255,255,.05);
    }

    .endgame-stat-label {
      font-size: 12px;
      color: #94a3b8;
      margin-bottom: 6px;
    }

    .endgame-stat-value {
      font-size: 20px;
      font-weight: 900;
    }

    .endgame-exp-box {
      text-align: left;
      border-radius: 18px;
      padding: 16px;
      margin-bottom: 18px;
      background: rgba(255,255,255,.04);
      border: 1px solid rgba(255,255,255,.05);
    }

    .endgame-exp-top {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: center;
      margin-bottom: 10px;
    }

    .endgame-exp-gain {
      color: #22c55e;
      font-weight: 900;
      font-size: 18px;
    }

    .endgame-exp-progress {
      width: 100%;
      height: 12px;
      border-radius: 999px;
      overflow: hidden;
      background: rgba(255,255,255,.08);
      margin-bottom: 8px;
    }

    .endgame-exp-progress > div {
      height: 100%;
      width: 0%;
      border-radius: 999px;
      background: linear-gradient(90deg, #22c55e 0%, #84cc16 50%, #facc15 100%);
      transition: width .55s ease;
    }

    .endgame-exp-meta {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
      color: #cbd5e1;
    }

    .endgame-actions {
      display: flex;
      gap: 12px;
      justify-content: center;
      flex-wrap: wrap;
      margin-top: 10px;
    }

    .endgame-btn {
      min-width: 180px;
      border: 0;
      border-radius: 16px;
      padding: 14px 18px;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      transition: transform .15s ease, opacity .15s ease;
    }

    .endgame-btn:hover {
      transform: translateY(-1px);
    }

    .endgame-btn.primary {
      background: linear-gradient(135deg, #22c55e 0%, #84cc16 100%);
      color: #0b1220;
    }

    .endgame-btn.secondary {
      background: rgba(255,255,255,.08);
      color: #f8fafc;
      border: 1px solid rgba(255,255,255,.08);
    }

    @media (max-width: 640px) {
      .endgame-modal {
        padding: 22px 16px;
      }

      .endgame-title {
        font-size: 28px;
      }

      .endgame-stats {
        grid-template-columns: 1fr;
      }

      .exp-hud {
        left: 12px;
        right: 12px;
        bottom: 12px;
        width: auto;
        transform: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function getStoredProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return { exp: 0 };
    const parsed = JSON.parse(raw);
    return {
      exp: Math.max(0, Number(parsed?.exp || 0))
    };
  } catch {
    return { exp: 0 };
  }
}

function saveStoredProgress(progress) {
  localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
    exp: Math.max(0, Number(progress?.exp || 0))
  }));
}

function getRequiredExpForLevel(level) {
  const lvl = Math.max(1, Number(level || 1));
  return 100 + (lvl - 1) * 40;
}

function getLevelProgressData(totalExp) {
  let exp = Math.max(0, Number(totalExp || 0));
  let level = 1;
  let need = getRequiredExpForLevel(level);

  while (exp >= need) {
    exp -= need;
    level += 1;
    need = getRequiredExpForLevel(level);
  }

  return {
    totalExp: Math.max(0, Number(totalExp || 0)),
    level,
    currentExp: exp,
    needExp: need,
    percent: Math.max(0, Math.min(100, (exp / need) * 100))
  };
}

function ensureExpHud() {
  ensureProgressUiStyles();
  if (expHudRoot) return;

  expHudRoot = document.createElement("div");
  expHudRoot.className = "exp-hud";
  expHudRoot.innerHTML = `
    <div class="exp-hud-top">
      <div>
        <div class="exp-hud-title">Твой уровень</div>
        <div class="exp-hud-level" id="expHudLevelText">Уровень 1</div>
      </div>
      <div class="exp-hud-badge" id="expHudBadge">LVL 1</div>
    </div>

    <div class="exp-hud-progress-wrap">
      <div class="exp-hud-progress-bar" id="expHudBar"></div>
    </div>

    <div class="exp-hud-meta">
      <div id="expHudCurrent">0 / 100 XP</div>
      <div id="expHudTotal">Всего: 0 XP</div>
    </div>
  `;
  document.body.appendChild(expHudRoot);
}

function renderExpHud() {
  ensureExpHud();
  const progress = getLevelProgressData(getStoredProgress().exp);

  const levelText = expHudRoot.querySelector("#expHudLevelText");
  const badge = expHudRoot.querySelector("#expHudBadge");
  const bar = expHudRoot.querySelector("#expHudBar");
  const current = expHudRoot.querySelector("#expHudCurrent");
  const total = expHudRoot.querySelector("#expHudTotal");

  if (levelText) levelText.textContent = `Уровень ${progress.level}`;
  if (badge) badge.textContent = `LVL ${progress.level}`;
  if (bar) bar.style.width = `${progress.percent}%`;
  if (current) current.textContent = `${progress.currentExp} / ${progress.needExp} XP`;
  if (total) total.textContent = `Всего: ${progress.totalExp} XP`;
}

function getAppliedFinishKeys() {
  try {
    const raw = localStorage.getItem(PROGRESS_APPLIED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAppliedFinishKey(key) {
  const prev = getAppliedFinishKeys();
  if (prev.includes(key)) return;
  const next = [...prev, key].slice(-60);
  localStorage.setItem(PROGRESS_APPLIED_STORAGE_KEY, JSON.stringify(next));
}

function hasAppliedFinishKey(key) {
  return getAppliedFinishKeys().includes(key);
}

function buildFinishRewardKey(finishData) {
  const finishedAt = finishData?.finishedAt || finishData?.finishMeta?.finishedAt || "unknown";
  return `${roomId || "room"}_${myUserId || "user"}_${finishedAt}`;
}

function getMyExpRewardFromFinish(finishData) {
  const rewards = Array.isArray(finishData?.expRewards)
    ? finishData.expRewards
    : Array.isArray(finishData?.finishMeta?.expRewards)
      ? finishData.finishMeta.expRewards
      : [];

  const myReward = rewards.find((r) => String(r.userId || "") === String(myUserId || ""));
  return Number(myReward?.expGained || 0);
}

function applyFinishExpRewardIfNeeded(finishData) {
  const key = buildFinishRewardKey(finishData);
  if (hasAppliedFinishKey(key)) {
    return {
      applied: false,
      expGained: 0,
      before: getLevelProgressData(getStoredProgress().exp),
      after: getLevelProgressData(getStoredProgress().exp),
      levelUpCount: 0
    };
  }

  const expGained = getMyExpRewardFromFinish(finishData);
  const beforeRaw = getStoredProgress();
  const before = getLevelProgressData(beforeRaw.exp);

  const nextExp = beforeRaw.exp + expGained;
  saveStoredProgress({ exp: nextExp });
  saveAppliedFinishKey(key);

  const after = getLevelProgressData(nextExp);
  renderExpHud();

  return {
    applied: true,
    expGained,
    before,
    after,
    levelUpCount: Math.max(0, Number(after.level || 1) - Number(before.level || 1))
  };
}

function ensureEndGameModal() {
  ensureProgressUiStyles();
  if (endGameOverlay) return;

  endGameOverlay = document.createElement("div");
  endGameOverlay.className = "endgame-overlay";
  endGameOverlay.innerHTML = `
    <div class="endgame-modal">
      <div class="endgame-icon win" id="endGameIcon">🏆</div>
      <div class="endgame-title" id="endGameTitle">Матч завершён</div>
      <div class="endgame-subtitle" id="endGameSubtitle">—</div>

      <div class="endgame-stats">
        <div class="endgame-stat">
          <div class="endgame-stat-label">Победитель</div>
          <div class="endgame-stat-value" id="endGameWinner">—</div>
        </div>
        <div class="endgame-stat">
          <div class="endgame-stat-label">Ходов</div>
          <div class="endgame-stat-value" id="endGameMoves">0</div>
        </div>
        <div class="endgame-stat">
          <div class="endgame-stat-label">Кругов</div>
          <div class="endgame-stat-value" id="endGameRounds">0</div>
        </div>
      </div>

      <div class="endgame-exp-box">
        <div class="endgame-exp-top">
          <div>
            <div style="font-size:13px;color:#94a3b8;">Награда за матч</div>
            <div style="font-size:18px;font-weight:900;" id="endGameLevelText">Уровень 1</div>
          </div>
          <div class="endgame-exp-gain" id="endGameExpGain">+0 XP</div>
        </div>

        <div class="endgame-exp-progress">
          <div id="endGameExpBar"></div>
        </div>

        <div class="endgame-exp-meta">
          <div id="endGameExpCurrent">0 / 100 XP</div>
          <div id="endGameExpTotal">Всего: 0 XP</div>
        </div>

        <div id="endGameLevelUpText" style="margin-top:10px;font-size:13px;color:#facc15;font-weight:800;"></div>
      </div>

      <div class="endgame-actions">
        <button type="button" class="endgame-btn secondary" id="endGameCloseBtn">Закрыть</button>
        <button type="button" class="endgame-btn primary" id="endGameLobbyBtn">Вернуться в лобби</button>
      </div>
    </div>
  `;

  document.body.appendChild(endGameOverlay);

  endGameOverlay.querySelector("#endGameCloseBtn").addEventListener("click", () => {
    hideEndGameModal();
  });

  endGameOverlay.querySelector("#endGameLobbyBtn").addEventListener("click", () => {
    goToLobby();
  });
}

function hideEndGameModal() {
  if (!endGameOverlay) return;
  endGameOverlay.classList.remove("show");
}

function goToLobby() {
  if (document.referrer && document.referrer.startsWith(window.location.origin)) {
    window.location.href = document.referrer;
    return;
  }
  window.location.href = "lobby.html";
}

function showEndGameModalFromFinishData(finishData) {
  if (!finishData) return;

  const screenKey = `${roomId || "room"}_${finishData.finishedAt || finishData?.finishMeta?.finishedAt || "finished"}`;
  if (finishScreenShownKey === screenKey) return;
  finishScreenShownKey = screenKey;

  const rewardResult = applyFinishExpRewardIfNeeded(finishData);
  const winnerId = finishData.winnerId || finishData?.finishMeta?.winnerId || null;
  const winnerUsername = finishData.winnerUsername || finishData?.finishMeta?.winnerUsername || "Игрок";
  const totalMoves = Number(finishData.totalMoves || finishData?.finishMeta?.totalMoves || 0);
  const totalRounds = Number(finishData.totalRounds || finishData?.finishMeta?.totalRounds || 0);
  const isWinner = String(winnerId || "") === String(myUserId || "");

  ensureEndGameModal();

  const icon = endGameOverlay.querySelector("#endGameIcon");
  const title = endGameOverlay.querySelector("#endGameTitle");
  const subtitle = endGameOverlay.querySelector("#endGameSubtitle");
  const winner = endGameOverlay.querySelector("#endGameWinner");
  const moves = endGameOverlay.querySelector("#endGameMoves");
  const rounds = endGameOverlay.querySelector("#endGameRounds");
  const expGain = endGameOverlay.querySelector("#endGameExpGain");
  const levelText = endGameOverlay.querySelector("#endGameLevelText");
  const bar = endGameOverlay.querySelector("#endGameExpBar");
  const current = endGameOverlay.querySelector("#endGameExpCurrent");
  const total = endGameOverlay.querySelector("#endGameExpTotal");
  const levelUpText = endGameOverlay.querySelector("#endGameLevelUpText");

  if (icon) {
    icon.className = `endgame-icon ${isWinner ? "win" : "lose"}`;
    icon.textContent = isWinner ? "🏆" : "✕";
  }

  if (title) title.textContent = isWinner ? "Вы победили!" : "Вы проиграли";
  if (subtitle) {
    subtitle.textContent = isWinner
      ? "Ты остался последним игроком в матче и забрал победу."
      : `Матч завершён. Победитель — ${winnerUsername}.`;
  }

  if (winner) winner.textContent = winnerUsername;
  if (moves) moves.textContent = String(totalMoves);
  if (rounds) rounds.textContent = String(totalRounds);

  if (expGain) expGain.textContent = `+${rewardResult.expGained} XP`;
  if (levelText) levelText.textContent = `Уровень ${rewardResult.after.level}`;
  if (bar) bar.style.width = `${rewardResult.after.percent}%`;
  if (current) current.textContent = `${rewardResult.after.currentExp} / ${rewardResult.after.needExp} XP`;
  if (total) total.textContent = `Всего: ${rewardResult.after.totalExp} XP`;

  if (levelUpText) {
    if (rewardResult.levelUpCount > 0) {
      levelUpText.textContent = `Поздравляем! Уровень повышен на ${rewardResult.levelUpCount}.`;
    } else if (rewardResult.expGained > 0) {
      levelUpText.textContent = "EXP начислен за завершённый матч.";
    } else {
      levelUpText.textContent = "Награда уже была начислена ранее.";
    }
  }

  endGameOverlay.classList.add("show");

  showToast({
    type: isWinner ? "success" : "info",
    title: isWinner ? "Матч выигран" : "Матч завершён",
    text: isWinner
      ? `Ты победил и получил +${rewardResult.expGained} XP.`
      : `Победитель: ${winnerUsername}. Ты получил +${rewardResult.expGained} XP.`,
    duration: 5000
  });
}

function tryShowFinishFromState(state) {
  const finishMeta = state?.finishMeta || null;
  if (!finishMeta) return;

  showEndGameModalFromFinishData({
    roomId: state.roomId || roomId,
    winnerId: finishMeta.winnerId,
    winnerUsername: finishMeta.winnerUsername,
    winnerColor: finishMeta.winnerColor,
    totalMoves: finishMeta.totalMoves,
    totalRounds: finishMeta.totalRounds,
    finishedAt: finishMeta.finishedAt,
    expRewards: Array.isArray(finishMeta.expRewards) ? finishMeta.expRewards : []
  });
}

/* =========================================================
   DEBT UI
========================================================= */

function formatDebtReasonLabel(reason) {
  if (reason === "rent") return "Оплата аренды";
  if (reason === "tax") return "Оплата налога";
  if (reason === "chance") return "Оплата штрафа";
  return "Погашение долга";
}

function formatDebtReasonText(reason, creditorName) {
  if (reason === "rent") {
    return creditorName
      ? `Ты попал на чужое поле. Нужно оплатить аренду игроку ${creditorName}.`
      : "Ты попал на чужое поле. Нужно оплатить аренду.";
  }
  if (reason === "tax") return "Ты попал на налоговую клетку. Нужно оплатить налог.";
  if (reason === "chance") return "Сработала карта со штрафом. Нужно погасить долг.";
  return "Нужно погасить текущий долг, прежде чем игра продолжится.";
}

function getMyPlayer() {
  return getPlayerByUserId(myUserId);
}

function getMyOwnedProperties() {
  const board = Array.isArray(lastState?.board) ? lastState.board : [];
  return board
    .filter((cell) => cell.type === "property" && String(cell.ownerId || "") === String(myUserId || ""))
    .sort((a, b) => Number(a.pos) - Number(b.pos));
}

function getEstimatedLiquidAssets(player) {
  const mePlayer = player || getMyPlayer();
  let total = Number(mePlayer?.money || 0);
  const props = getMyOwnedProperties();

  props.forEach((cell) => {
    if (cell.mortgaged) return;
    total += Number(cell.mortgagePrice || 0);

    const houseLevel = Number(cell.houseLevel || 0);
    const houseCost = Number(cell.houseCost || 0);
    if (houseLevel > 0 && houseCost > 0) {
      total += houseLevel * Math.round(houseCost * 0.5);
    }
  });

  return total;
}

function canPotentiallyCoverDebt(amount) {
  return getEstimatedLiquidAssets() >= Number(amount || 0);
}

function ensureDebtModal() {
  if (debtModalOverlay) return;

  debtModalOverlay = document.createElement("div");
  debtModalOverlay.className = "game-modal-overlay hidden";
  debtModalOverlay.innerHTML = `
    <div class="game-modal" style="width:min(560px,100%)">
      <div class="game-modal-header">
        <h3 id="debtModalHeader">Погашение долга</h3>
        <div class="app-modal-subtitle" id="debtModalSubtitle"></div>
      </div>
      <div class="game-modal-body">
        <div class="modal-summary-card">
          <div class="modal-summary-row">
            <div class="label">Причина</div>
            <div class="value accent" id="debtReasonLabel">—</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">Сумма к оплате</div>
            <div class="value negative" id="debtAmountValue">$0</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">У тебя сейчас</div>
            <div class="value" id="debtMoneyValue">$0</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">Оценка активов</div>
            <div class="value" id="debtAssetsValue">$0</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">После оплаты</div>
            <div class="value" id="debtAfterValue">$0</div>
          </div>
        </div>

        <div class="debt-help-box">
          <div class="debt-help-title" id="debtHelpTitle">Что можно сделать</div>
          <div class="debt-help-text" id="debtHelpText"></div>
        </div>
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="debtAssetsBtn">Открыть активы</button>
        <button type="button" class="game-modal-btn decline" id="debtSurrenderBtn">Сдаться</button>
        <button type="button" class="game-modal-btn confirm" id="debtPayBtn">Оплатить</button>
      </div>
    </div>
  `;

  document.body.appendChild(debtModalOverlay);

  const assetsBtn = debtModalOverlay.querySelector("#debtAssetsBtn");
  const surrenderBtn = debtModalOverlay.querySelector("#debtSurrenderBtn");
  const payBtn = debtModalOverlay.querySelector("#debtPayBtn");

  assetsBtn.addEventListener("click", () => {
    openDebtAssetsModal();
  });

  surrenderBtn.addEventListener("click", () => {
  hideDebtModal();

  openConfirmModal({
    title: "Сдаться?",
    subtitle: "Ты сразу станешь банкротом и вылетишь из матча.",
    text: "Это действие уже нельзя будет отменить.",
    confirmText: "Сдаться",
    cancelText: "Остаться в игре",
    confirmVariant: "danger",
    icon: "danger",
    onConfirm: () => {
      socket.emit("surrenderGame", {
        roomId,
        userId: myUserId,
        username: myUsername
      });
    }
  });
});


  payBtn.addEventListener("click", () => {
    if (!debtInfoData) return;
    socket.emit("payPendingDebt", {
      roomId,
      userId: myUserId,
      username: myUsername
    });
  });
}

function showDebtModal(pendingAction) {
  ensureDebtModal();
  debtInfoData = pendingAction || null;

  if (!debtModalOverlay || !debtInfoData) return;

  const amount = Number(debtInfoData.amount || 0);
  const myPlayer = getMyPlayer();
  const currentMoney = Number(myPlayer?.money || 0);
  const liquidAssets = getEstimatedLiquidAssets(myPlayer);
  const afterPay = currentMoney - amount;

  debtModalOverlay.querySelector("#debtModalHeader").textContent = formatDebtReasonLabel(debtInfoData.reason);
  debtModalOverlay.querySelector("#debtModalSubtitle").textContent =
    formatDebtReasonText(debtInfoData.reason, debtInfoData.creditorName);

  debtModalOverlay.querySelector("#debtReasonLabel").textContent =
    debtInfoData.title || formatDebtReasonLabel(debtInfoData.reason);
  debtModalOverlay.querySelector("#debtAmountValue").textContent = formatMoney(amount);
  debtModalOverlay.querySelector("#debtMoneyValue").textContent = formatMoney(currentMoney);
  debtModalOverlay.querySelector("#debtAssetsValue").textContent = formatMoney(liquidAssets);

  const afterEl = debtModalOverlay.querySelector("#debtAfterValue");
  afterEl.textContent = formatMoney(afterPay);
  afterEl.className = `value ${afterPay >= 0 ? "positive" : "negative"}`;

  const payBtn = debtModalOverlay.querySelector("#debtPayBtn");
  const assetsBtn = debtModalOverlay.querySelector("#debtAssetsBtn");
  const helpTitle = debtModalOverlay.querySelector("#debtHelpTitle");
  const helpText = debtModalOverlay.querySelector("#debtHelpText");

  const hasUsefulAssets = liquidAssets > currentMoney;
  const canCoverWithAssets = canPotentiallyCoverDebt(amount);

  if (currentMoney >= amount) {
    payBtn.disabled = false;
    payBtn.textContent = "Оплатить";

    assetsBtn.disabled = !hasUsefulAssets;
    helpTitle.textContent = "У тебя хватает денег";
    helpText.textContent = "Можно сразу подтвердить оплату и продолжить игру.";
  } else if (canCoverWithAssets && hasUsefulAssets) {
    payBtn.disabled = true;
    payBtn.textContent = "Сначала собери сумму";

    assetsBtn.disabled = false;
    helpTitle.textContent = "Можно спастись активами";
    helpText.textContent =
      "У тебя не хватает денег прямо сейчас, но есть активы. Открой список активов, заложи поля или продай домики, затем вернись и оплати долг.";
  } else {
    payBtn.disabled = true;
    payBtn.textContent = "Недостаточно средств";

    assetsBtn.disabled = true;
    helpTitle.textContent = "Активов недостаточно";
    helpText.textContent =
      "Даже с учётом доступных активов сумма не покрывается. Остаётся только сдаться.";
  }

  debtModalOverlay.classList.remove("hidden");
}

function hideDebtModal() {
  if (!debtModalOverlay) return;
  debtModalOverlay.classList.add("hidden");
  debtInfoData = null;
}

function ensureDebtAssetsModal() {
  if (debtAssetsOverlay) return;

  debtAssetsOverlay = document.createElement("div");
  debtAssetsOverlay.className = "game-modal-overlay hidden";
  debtAssetsOverlay.innerHTML = `
    <div class="game-modal" style="width:min(860px,100%)">
      <div class="game-modal-header">
        <h3>Твои активы</h3>
        <div class="app-modal-subtitle">
          Здесь можно заложить поле, выкупить его или продать домики, чтобы закрыть долг.
        </div>
      </div>
      <div class="game-modal-body">
        <div class="modal-summary-card" style="margin-bottom:14px;">
          <div class="modal-summary-row">
            <div class="label">Текущие деньги</div>
            <div class="value accent" id="debtAssetsMoneyValue">$0</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">Нужно для оплаты</div>
            <div class="value negative" id="debtAssetsNeedValue">$0</div>
          </div>
          <div class="modal-summary-row">
            <div class="label">Оценка всех ликвидных активов</div>
            <div class="value" id="debtAssetsTotalValue">$0</div>
          </div>
        </div>

        <div id="debtAssetsGrid" class="debt-assets-grid"></div>
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="debtAssetsCloseBtn">Закрыть</button>
      </div>
    </div>
  `;

  document.body.appendChild(debtAssetsOverlay);

  debtAssetsOverlay.querySelector("#debtAssetsCloseBtn").addEventListener("click", () => {
    hideDebtAssetsModal();
  });
}

function hideDebtAssetsModal() {
  if (!debtAssetsOverlay) return;
  debtAssetsOverlay.classList.add("hidden");
}

function openDebtAssetsModal() {
  ensureDebtAssetsModal();
  renderDebtAssetsModal();
  debtAssetsOverlay.classList.remove("hidden");
}

function renderDebtAssetsModal() {
  if (!debtAssetsOverlay) return;

  const myPlayer = getMyPlayer();
  const amount = Number(lastState?.pendingAction?.amount || 0);
  const properties = getMyOwnedProperties();

  debtAssetsOverlay.querySelector("#debtAssetsMoneyValue").textContent = formatMoney(myPlayer?.money || 0);
  debtAssetsOverlay.querySelector("#debtAssetsNeedValue").textContent = formatMoney(amount);
  debtAssetsOverlay.querySelector("#debtAssetsTotalValue").textContent = formatMoney(getEstimatedLiquidAssets(myPlayer));

  const grid = debtAssetsOverlay.querySelector("#debtAssetsGrid");
  grid.innerHTML = "";

  if (!properties.length) {
    grid.innerHTML = `
      <div class="debt-empty-box">
        У тебя нет активных полей для управления.<br>
        Если денег всё ещё не хватает, игра может закончиться банкротством.
      </div>
    `;
    return;
  }

  properties.forEach((cell) => {
    const ownerFullGroup = playerOwnsFullGroup(myUserId, cell);
    const houseLevel = Number(cell.houseLevel || 0);
    const isMortgaged = Boolean(cell.mortgaged);

    const card = document.createElement("div");
    card.className = "debt-asset-card";

    const mortgagePrice = Number(cell.mortgagePrice || 0);
    const redeemPrice = Number(cell.redeemPrice || 0);
    const sellHouseValue = Math.round(Number(cell.houseCost || 0) * 0.5);

    const badges = [];
    badges.push(`Поле #${cell.pos}`);
    badges.push(isMortgaged ? "Заложено" : "Активно");
    if (ownerFullGroup) badges.push("Собрана монополия");
    if (houseLevel > 0) badges.push(`Домиков: ${houseLevel}`);

    card.innerHTML = `
      <div class="debt-asset-top">
        <div class="debt-asset-title">${cell.title}</div>
        <div class="debt-asset-meta">${formatMoney(cell.price || 0)}</div>
      </div>

      <div class="debt-asset-meta">
        ${isMortgaged
          ? `Выкуп: <b>${formatMoney(redeemPrice)}</b>${Number(cell.mortgageTurnsLeft || 0) > 0 ? ` · Осталось ходов: ${Number(cell.mortgageTurnsLeft || 0)}` : ""}`
          : `Залог: <b>${formatMoney(mortgagePrice)}</b>`}
        ${houseLevel > 0 ? ` · Продажа домика: <b>${formatMoney(sellHouseValue)}</b>` : ""}
      </div>

      <div class="debt-asset-badges"></div>
      <div class="debt-asset-actions"></div>
    `;

    const badgesWrap = card.querySelector(".debt-asset-badges");
    badges.forEach((badge) => {
      const el = document.createElement("div");
      el.className = "debt-asset-badge";
      el.textContent = badge;
      badgesWrap.appendChild(el);
    });

    const actionsWrap = card.querySelector(".debt-asset-actions");

    if (!isMortgaged && houseLevel === 0) {
      const mortgageBtn = document.createElement("button");
      mortgageBtn.type = "button";
      mortgageBtn.className = "debt-asset-btn warn";
      mortgageBtn.textContent = `Заложить за ${formatMoney(mortgagePrice)}`;
      mortgageBtn.addEventListener("click", () => {
        socket.emit("mortgageProperty", {
          roomId,
          position: cell.pos,
          userId: myUserId,
          username: myUsername
        });
      });
      actionsWrap.appendChild(mortgageBtn);
    }

    if (isMortgaged) {
      const redeemBtn = document.createElement("button");
      redeemBtn.type = "button";
      redeemBtn.className = "debt-asset-btn ghost";
      redeemBtn.textContent = `Выкупить за ${formatMoney(redeemPrice)}`;
      redeemBtn.disabled = Number(myPlayer?.money || 0) < redeemPrice;
      redeemBtn.addEventListener("click", () => {
        socket.emit("redeemMortgagedProperty", {
          roomId,
          position: cell.pos,
          userId: myUserId,
          username: myUsername
        });
      });
      actionsWrap.appendChild(redeemBtn);
    }

    if (houseLevel > 0) {
      const sellHouseBtn = document.createElement("button");
      sellHouseBtn.type = "button";
      sellHouseBtn.className = "debt-asset-btn primary";
      sellHouseBtn.textContent = `Продать домик за ${formatMoney(sellHouseValue)}`;
      sellHouseBtn.addEventListener("click", () => {
        socket.emit("sellHouse", {
          roomId,
          position: cell.pos,
          userId: myUserId,
          username: myUsername
        });
      });
      actionsWrap.appendChild(sellHouseBtn);
    }

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "debt-asset-btn ghost";
    infoBtn.textContent = "Открыть карточку";
    infoBtn.addEventListener("click", () => {
      openPropertyInfoModal(cell.pos);
    });
    actionsWrap.appendChild(infoBtn);

    grid.appendChild(card);
  });
}

/* =========================================================
   ECONOMY HELPERS
========================================================= */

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

function enrichCell(cell) {
  if (cell.type !== "property") return { ...cell };

  const price = Number(cell.price || 0);
  const houseCost = Math.max(300, roundTo100(price * 0.35));
  const mortgagePrice = roundTo50(price * 0.5);
  const redeemPrice = roundTo50(mortgagePrice * 1.2);
  const rentLevels = buildRentLevels(price);

  return {
    ...cell,
    houseCost,
    mortgagePrice,
    redeemPrice,
    rentLevels,
    meta: `$${price}`
  };
}

/* =========================================================
   BOARD DATA
========================================================= */

const RAW_BOARD_CELLS = [
  { pos: 0, title: "Старт", type: "start", meta: "+2000 / +1000", image: "photo/cards/start.png" },

  { pos: 1, title: "Валберис", type: "property", color: "#8B4513", price: 600, image: "photo/cards/wb.png" },
  { pos: 2, title: "Озон", type: "property", color: "#8B4513", price: 700, image: "photo/cards/ozon.png" },
  { pos: 3, title: "Я. Маркет", type: "property", color: "#8B4513", price: 800, image: "photo/cards/yanmark.png" },
  { pos: 4, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },
  { pos: 5, title: "Мазда", type: "property", color: "#f52f81ff", price: 1000, image: "photo/cards/mazda.jpg" },
  { pos: 6, title: "Я. Музыка", type: "property", color: "#1cdd16ff", price: 1200, image: "photo/cards/yanmuz.png" },
  { pos: 7, title: "Сбер Звук", type: "property", color: "#1cdd16ff", price: 1300, image: "photo/cards/sberz.png" },
  { pos: 8, title: "Вк Музыка", type: "property", color: "#1cdd16ff", price: 1400, image: "photo/cards/vkmuz.png" },
  { pos: 9, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },

  { pos: 10, title: "Тюрьма", type: "jail", meta: "Тюрьма", image: "photo/cards/jail.png" },

  { pos: 11, title: "Окко", type: "property", color: "#28adebff", price: 1800, image: "photo/cards/okko.png" },
  { pos: 12, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },
  { pos: 13, title: "КиноПоиск", type: "property", color: "#28adebff", price: 2000, image: "photo/cards/kinopoisk.png" },
  { pos: 14, title: "Иви", type: "property", color: "#28adebff", price: 2200, image: "photo/cards/ivi.png" },
  { pos: 15, title: "Хавал", type: "property", color: "#f52f81ff", price: 2400, image: "photo/cards/haval.png" },
  { pos: 16, title: "Налог", type: "tax", color: "#ef4444", meta: "$500", taxAmount: 500, image: "photo/cards/nalog.png" },
  { pos: 17, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },
  { pos: 18, title: "Рос. Нефть", type: "property", color: "#eb1ce0ff", price: 2800, image: "photo/cards/rosneft.png" },
  { pos: 19, title: "Газпром", type: "property", color: "#eb1ce0ff", price: 3000, image: "photo/cards/gazprom.png" },

  { pos: 20, title: "FREE", type: "free", meta: "Отдых", image: "photo/cards/chill.png" },

  { pos: 21, title: "365 дней", type: "property", color: "#b3e725ff", price: 3200, image: "photo/cards/365days.png" },
  { pos: 22, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },
  { pos: 23, title: "Налог", type: "tax", color: "#ef4444", meta: "$700", taxAmount: 700, image: "photo/cards/nalog.png" },
  { pos: 24, title: "Каждый день", type: "property", color: "#b3e725ff", price: 3400, image: "photo/cards/kajday.png" },
  { pos: 25, title: "Ниссан", type: "property", color: "#f52f81ff", price: 3500, image: "photo/cards/nissan.png" },
  { pos: 26, title: "Шанс", type: "chance", color: "#ef4444", meta: "?", image: "photo/cards/chance.png" },
  { pos: 27, title: "Вк", type: "property", color: "#f59e0b", price: 3600, image: "photo/cards/vk.png" },
  { pos: 28, title: "Макс", type: "property", color: "#f59e0b", price: 3700, image: "photo/cards/maks.png" },
  { pos: 29, title: "Одноклассники", type: "property", color: "#f59e0b", price: 3800, image: "photo/cards/odnoclass.png" },

  { pos: 30, title: "GO TO", type: "goToJail", meta: "→ Jail", image: "photo/cards/gotojail.png" },

  { pos: 31, title: "Вкусно и точка", type: "property", color: "#0affffff", price: 3900, image: "photo/cards/vkustochka.png" },
  { pos: 32, title: "Налог", type: "tax", color: "#ef4444", meta: "$900", taxAmount: 900, image: "photo/cards/nalog.png" },
  { pos: 33, title: "Ростикс", type: "property", color: "#0affffff", price: 3950, image: "photo/cards/rosticks.png" },
  { pos: 34, title: "Пхали Хинкали", type: "property", color: "#0affffff", price: 3980, image: "photo/cards/phali.png" },
  { pos: 35, title: "Хонда", type: "property", color: "#f52f81ff", price: 4000, image: "photo/cards/honda.png" },
  { pos: 36, title: "Сбербанк", type: "property", color: "#065f46", price: 3700, image: "photo/cards/sber.png" },
  { pos: 37, title: "ТБанк", type: "property", color: "#065f46", price: 3850, image: "photo/cards/tbank.png" },
  { pos: 38, title: "Налог", type: "tax", color: "#ef4444", meta: "$1200", taxAmount: 1200, image: "photo/cards/nalog.png" },
  { pos: 39, title: "Втб", type: "property", color: "#065f46", price: 4000, image: "photo/cards/vtb.png" }
];

const BOARD_CELLS = RAW_BOARD_CELLS.map(enrichCell);
const boardMap = new Map(BOARD_CELLS.map((cell) => [Number(cell.pos), cell]));

function getCellData(pos) {
  return boardMap.get(Number(pos)) || {
    pos,
    title: getDefaultCellTitle(pos),
    type: "default",
    meta: `#${pos}`,
    image: "",
    color: ""
  };
}

function getBoardStateCell(pos) {
  const stateCell = lastState?.board?.find((c) => Number(c.pos) === Number(pos));
  const baseCell = getCellData(pos);

  if (!stateCell) return baseCell;

  return {
    ...baseCell,
    ...stateCell,
    rentLevels: Array.isArray(stateCell.rentLevels) && stateCell.rentLevels.length
      ? stateCell.rentLevels
      : baseCell.rentLevels,
    houseCost: Number(stateCell.houseCost || 0) > 0
      ? Number(stateCell.houseCost)
      : Number(baseCell.houseCost || 0),
    mortgagePrice: Number(stateCell.mortgagePrice || 0) > 0
      ? Number(stateCell.mortgagePrice)
      : Number(baseCell.mortgagePrice || 0),
    redeemPrice: Number(stateCell.redeemPrice || 0) > 0
      ? Number(stateCell.redeemPrice)
      : Number(baseCell.redeemPrice || 0),
    mortgaged: Boolean(stateCell.mortgaged),
    mortgageTurnsLeft: Math.max(0, Number(stateCell.mortgageTurnsLeft || 0)),
    houseLevel: Math.max(0, Math.min(5, Number(stateCell.houseLevel || 0)))
  };
}

function getCellSide(pos) {
  const p = Number(pos);
  if (p >= 1 && p <= 9) return "bottom";
  if (p >= 11 && p <= 19) return "left";
  if (p >= 21 && p <= 29) return "top";
  if (p >= 31 && p <= 39) return "right";
  return "corner";
}

function getDefaultCellTitle(pos) {
  if (pos === 0) return "START";
  if (pos === 10) return "JAIL";
  if (pos === 20) return "FREE";
  if (pos === 30) return "GO TO";
  return `Поле ${pos}`;
}

function getGroupPropertiesByColor(color) {
  const board = Array.isArray(lastState?.board) && lastState.board.length ? lastState.board : BOARD_CELLS;
  return board.filter((cell) => cell.type === "property" && String(cell.color || "") === String(color || ""));
}

function playerOwnsFullGroup(userId, cell) {
  if (!cell || cell.type !== "property" || !cell.color) return false;
  const group = getGroupPropertiesByColor(cell.color);
  if (!group.length) return false;
  return group.every((item) => String(item.ownerId || "") === String(userId || ""));
}

/* =========================================================
   BUY MODAL
========================================================= */

function createGameModal() {
  if (gameModalOverlay) return;

  gameModalOverlay = document.createElement("div");
  gameModalOverlay.className = "game-modal-overlay hidden";
  gameModalOverlay.innerHTML = `
    <div class="game-modal">
      <div class="game-modal-header">
        <h3>Покупка поля</h3>
      </div>
      <div class="game-modal-body">
        <div class="game-modal-title" id="buyFieldTitle">—</div>
        <div class="game-modal-price" id="buyFieldPrice">—</div>
        <p class="game-modal-text">Вы хотите купить это поле?</p>
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="buyDeclineBtn">Отказаться</button>
        <button type="button" class="game-modal-btn confirm" id="buyConfirmBtn">Купить</button>
      </div>
    </div>
  `;

  document.body.appendChild(gameModalOverlay);

  buyTitleEl = document.getElementById("buyFieldTitle");
  buyPriceEl = document.getElementById("buyFieldPrice");
  buyConfirmBtn = document.getElementById("buyConfirmBtn");
  buyDeclineBtn = document.getElementById("buyDeclineBtn");

  buyConfirmBtn.addEventListener("click", () => {
    socket.emit("buyProperty", { roomId, userId: myUserId, username: myUsername });
    hideBuyModal();
  });

  buyDeclineBtn.addEventListener("click", () => {
    socket.emit("declineProperty", { roomId, userId: myUserId, username: myUsername });
    hideBuyModal();
  });
}

function showBuyModal(title, price) {
  createGameModal();
  buyTitleEl.textContent = title || "Поле";
  buyPriceEl.textContent = `Цена: $${price || 0}`;
  gameModalOverlay.classList.remove("hidden");
}

function hideBuyModal() {
  if (!gameModalOverlay) return;
  gameModalOverlay.classList.add("hidden");
}

function flushPendingBuyOfferIfNeeded() {
  if (isAnimatingMove) return;
  if (!lastState?.pendingAction) return;
  if (String(lastState.pendingAction.userId || "") !== String(myUserId)) return;
  if (lastState.pendingAction.type !== "buy") return;

  const title = lastState.pendingAction.title || pendingBuyOfferData?.title || "Поле";
  const price = lastState.pendingAction.price || pendingBuyOfferData?.price || 0;

  pendingBuyOfferData = null;
  shouldOpenBuyAfterAnimation = false;
  showBuyModal(title, price);
}

/* =========================================================
   AUCTION MODAL
========================================================= */

function createAuctionModal() {
  if (auctionModalOverlay) return;

  auctionModalOverlay = document.createElement("div");
  auctionModalOverlay.className = "game-modal-overlay hidden";
  auctionModalOverlay.innerHTML = `
    <div class="game-modal">
      <div class="game-modal-header">
        <h3>Аукцион</h3>
      </div>
      <div class="game-modal-body">
        <div class="game-modal-title" id="auctionFieldTitle">—</div>
        <div class="game-modal-price" id="auctionFieldPrice">—</div>
        <p class="game-modal-text" id="auctionStatusText">—</p>
        <input
          id="auctionBidInput"
          type="number"
          min="0"
          step="1"
          placeholder="Ваша ставка"
          style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:#0d1117;color:#fff;outline:none;"
        />
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="auctionPassBtn">Пас</button>
        <button type="button" class="game-modal-btn confirm" id="auctionBidBtn">Сделать ставку</button>
      </div>
    </div>
  `;

  document.body.appendChild(auctionModalOverlay);

  auctionTitleEl = document.getElementById("auctionFieldTitle");
  auctionPriceEl = document.getElementById("auctionFieldPrice");
  auctionStatusEl = document.getElementById("auctionStatusText");
  auctionBidInput = document.getElementById("auctionBidInput");
  auctionBidBtn = document.getElementById("auctionBidBtn");
  auctionPassBtn = document.getElementById("auctionPassBtn");

  auctionBidBtn.addEventListener("click", () => {
    const bidAmount = Number(auctionBidInput?.value || 0);
    if (!roomId || !Number.isFinite(bidAmount) || bidAmount <= 0) return;

    socket.emit("placeAuctionBid", {
      roomId,
      userId: myUserId,
      username: myUsername,
      bidAmount
    });
  });

  auctionPassBtn.addEventListener("click", () => {
    if (!roomId) return;
    socket.emit("passAuction", {
      roomId,
      userId: myUserId,
      username: myUsername
    });
  });

  auctionBidInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      auctionBidBtn.click();
    }
  });
}

function hideAuctionModal() {
  if (!auctionModalOverlay) return;
  auctionModalOverlay.classList.add("hidden");
}

function syncAuctionModal(state) {
  createAuctionModal();

  const auction = state?.auctionState;
  if (!auction?.active) {
    hideAuctionModal();
    return;
  }

  const participants = Array.isArray(auction.participants) ? auction.participants : [];
  const meParticipant = participants.find((p) => String(p.userId || "") === String(myUserId || ""));
  const myPlayer = getPlayerByUserId(myUserId);

  if (!meParticipant || myPlayer?.bankrupt) {
    hideAuctionModal();
    return;
  }

  const minBid = auction.leaderUserId
    ? Number(auction.currentBid || 0) + 100
    : Number(auction.startPrice || 0);

  const myMoney = Number(myPlayer?.money || 0);
  const iAmLeader = String(auction.leaderUserId || "") === String(myUserId || "");

  auctionTitleEl.textContent = auction.title || "Поле";
  auctionPriceEl.textContent = `Текущая ставка: $${Number(auction.currentBid || 0)} · Минимум: $${minBid}`;

  if (meParticipant.passed) {
    auctionStatusEl.textContent = "Вы уже вышли из аукциона. Ждём остальных игроков.";
    auctionBidInput.value = "";
    auctionBidInput.disabled = true;
    auctionBidBtn.disabled = true;
    auctionPassBtn.disabled = true;
  } else if (iAmLeader) {
    auctionStatusEl.textContent = `Вы лидируете${auction.leaderUsername ? `: ${auction.leaderUsername}` : ""}. Ждём решения остальных игроков.`;
    auctionBidInput.value = "";
    auctionBidInput.disabled = true;
    auctionBidBtn.disabled = true;
    auctionPassBtn.disabled = false;
  } else {
    auctionStatusEl.textContent = auction.leaderUsername
      ? `Сейчас лидирует ${auction.leaderUsername}. У вас: $${myMoney}.`
      : `Аукцион начался. У вас: $${myMoney}.`;

    auctionBidInput.disabled = false;
    auctionBidBtn.disabled = minBid > myMoney;
    auctionPassBtn.disabled = false;

    const currentValue = Number(auctionBidInput.value || 0);
    if (!currentValue || currentValue < minBid || currentValue > myMoney) {
      auctionBidInput.value = String(Math.min(Math.max(minBid, 1), Math.max(myMoney, minBid)));
    }

    auctionBidInput.min = String(minBid);
    auctionBidInput.max = String(Math.max(myMoney, minBid));
  }

  auctionModalOverlay.classList.remove("hidden");
}

/* =========================================================
   PROPERTY INFO MODAL
========================================================= */

function createPropertyInfoModal() {
  if (propertyInfoOverlay) return;

  propertyInfoOverlay = document.createElement("div");
  propertyInfoOverlay.className = "game-modal-overlay hidden";
  propertyInfoOverlay.innerHTML = `
    <div class="game-modal" style="max-width:560px;overflow:hidden;">
      <div style="background:#d8ab2f;color:#fff;padding:18px 20px;">
        <div id="propertyInfoTitle" style="font-size:22px;font-weight:800;line-height:1.2;">—</div>
        <div id="propertyInfoType" style="font-size:14px;opacity:.92;margin-top:4px;">—</div>
      </div>
      <div class="game-modal-body">
        <div id="propertyInfoBody"></div>
      </div>
      <div class="game-modal-actions" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
        <button type="button" class="game-modal-btn decline" id="propertyInfoCloseBtn">Закрыть</button>
        <button type="button" class="game-modal-btn decline" id="propertyMortgageBtn">Заложить</button>
        <button type="button" class="game-modal-btn confirm" id="propertyBuildBtn">Построить домик</button>
      </div>
    </div>
  `;

  document.body.appendChild(propertyInfoOverlay);

  propertyInfoTitleEl = document.getElementById("propertyInfoTitle");
  propertyInfoTypeEl = document.getElementById("propertyInfoType");
  propertyInfoBodyEl = document.getElementById("propertyInfoBody");
  propertyBuildBtn = document.getElementById("propertyBuildBtn");
  propertyMortgageBtn = document.getElementById("propertyMortgageBtn");

  document.getElementById("propertyInfoCloseBtn").addEventListener("click", hidePropertyInfoModal);

  propertyBuildBtn.addEventListener("click", () => {
    if (openedInfoPos == null) return;
    socket.emit("buildHouse", {
      roomId,
      position: openedInfoPos,
      userId: myUserId,
      username: myUsername
    });
  });

  propertyMortgageBtn.addEventListener("click", () => {
    if (openedInfoPos == null) return;

    const cell = getBoardStateCell(openedInfoPos);
    if (!cell) return;

    if (cell.mortgaged) {
      socket.emit("redeemMortgagedProperty", {
        roomId,
        position: openedInfoPos,
        userId: myUserId,
        username: myUsername
      });
    } else {
      socket.emit("mortgageProperty", {
        roomId,
        position: openedInfoPos,
        userId: myUserId,
        username: myUsername
      });
    }
  });
}

function hidePropertyInfoModal() {
  if (!propertyInfoOverlay) return;
  propertyInfoOverlay.classList.add("hidden");
  openedInfoPos = null;
}

function openPropertyInfoModal(pos) {
  createPropertyInfoModal();
  openedInfoPos = Number(pos);
  renderPropertyInfoModal();
  propertyInfoOverlay.classList.remove("hidden");
}

function renderPropertyInfoModal() {
  if (openedInfoPos == null || !propertyInfoOverlay) return;

  const cell = getBoardStateCell(openedInfoPos);
  if (!cell) return;

  propertyInfoTitleEl.textContent = cell.title || "Поле";
  propertyInfoTypeEl.textContent =
    cell.type === "property"
      ? "Одежда / Бренд / Бизнес"
      : cell.type === "tax"
        ? "Налог"
        : cell.type === "chance"
          ? "Шанс"
          : "Служебная клетка";

  if (cell.type !== "property") {
    propertyInfoBodyEl.innerHTML = `
      <div style="font-size:15px;color:#c9d1d9;line-height:1.55;">
        ${
          cell.type === "tax"
            ? `При попадании на клетку игрок платит <b>$${Number(cell.taxAmount || 0)}</b>.`
            : cell.type === "chance"
              ? `Игрок получает случайное событие.`
              : `Служебная клетка игрового поля.`
        }
      </div>
    `;
    propertyBuildBtn.style.display = "none";
    propertyMortgageBtn.style.display = "none";
    return;
  }

  const rentLevels = Array.isArray(cell.rentLevels) && cell.rentLevels.length
    ? cell.rentLevels
    : buildRentLevels(Number(cell.price || 0));

  const ownerId = String(cell.ownerId || "");
  const houseLevel = Number(cell.houseLevel || 0);
  const owner = getPlayerByUserId(ownerId);
  const mePlayer = getPlayerByUserId(myUserId);
  const fullGroupOwned = playerOwnsFullGroup(myUserId, cell);

  const safeHouseCost = Number(cell.houseCost || Math.max(300, roundTo100(Number(cell.price || 0) * 0.35)));
  const safeMortgagePrice = Number(cell.mortgagePrice || roundTo50(Number(cell.price || 0) * 0.5));
  const safeRedeemPrice = Number(cell.redeemPrice || roundTo50(safeMortgagePrice * 1.2));
  const mortgageTurnsLeft = Math.max(0, Number(cell.mortgageTurnsLeft || 0));
  const isMortgaged = Boolean(cell.mortgaged);

  const rowsHtml = [0, 1, 2, 3, 4, 5]
    .map((lvl) => {
      const label = lvl === 0 ? "Базовая рента" : `${"★ ".repeat(lvl).trim()}`;
      const value = Number(rentLevels[lvl] || 0);
      return `
        <div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;color:${lvl === houseLevel ? "#d8ab2f" : "#e5e7eb"};">
          <div>${label}</div>
          <div style="font-weight:800;">${value}</div>
        </div>
      `;
    })
    .join("");

  const canBuild =
    ownerId === String(myUserId) &&
    !isMortgaged &&
    fullGroupOwned &&
    houseLevel < 5 &&
    !lastState?.pendingAction &&
    !lastState?.auctionState?.active &&
    !lastState?.winnerId &&
    Number(mePlayer?.money || 0) >= safeHouseCost;

  const canMortgage =
    ownerId === String(myUserId) &&
    !isMortgaged &&
    houseLevel === 0;

  const canRedeem =
    ownerId === String(myUserId) &&
    isMortgaged &&
    Number(mePlayer?.money || 0) >= safeRedeemPrice;

  const monopolyText = fullGroupOwned
    ? "Да, вся монополия собрана"
    : "Нет, вся монополия ещё не собрана";

  propertyInfoBodyEl.innerHTML = `
    <div style="display:grid;gap:8px;">
      ${rowsHtml}
      <div style="height:1px;background:rgba(255,255,255,.08);margin:8px 0;"></div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Стоимость поля</div>
        <div style="font-weight:800;">${Number(cell.price || 0)}</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Залог поля</div>
        <div style="font-weight:800;">${safeMortgagePrice}</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Выкуп поля</div>
        <div style="font-weight:800;">${safeRedeemPrice}</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Покупка филиала</div>
        <div style="font-weight:800;">${safeHouseCost}</div>
      </div>

      <div style="height:1px;background:rgba(255,255,255,.08);margin:8px 0;"></div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Текущий владелец</div>
        <div style="font-weight:800;">${owner?.username || "Никто"}</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Уровень филиала</div>
        <div style="font-weight:800;">${houseLevel} / 5</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#cbd5e1;">
        <div>Монополия по цвету</div>
        <div style="font-weight:800;">${monopolyText}</div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:${isMortgaged ? "#f59e0b" : "#22c55e"};">
        <div>Статус поля</div>
        <div style="font-weight:800;">${isMortgaged ? "Заложено" : "Активно"}</div>
      </div>

      ${
        isMortgaged
          ? `
          <div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;color:#f59e0b;">
            <div>Ходов до потери</div>
            <div style="font-weight:800;">${mortgageTurnsLeft}</div>
          </div>
          `
          : ""
      }
    </div>
  `;

  propertyBuildBtn.style.display = ownerId === String(myUserId) ? "" : "none";
  propertyMortgageBtn.style.display = ownerId === String(myUserId) ? "" : "none";

  propertyBuildBtn.disabled = !canBuild;
  propertyMortgageBtn.disabled = !(canMortgage || canRedeem);

  if (ownerId !== String(myUserId)) {
    propertyBuildBtn.textContent = "Построить домик";
    propertyMortgageBtn.textContent = "Заложить";
  } else if (isMortgaged) {
    propertyMortgageBtn.textContent = canRedeem
      ? `Выкупить за $${safeRedeemPrice}`
      : `Нужно $${safeRedeemPrice}`;
  } else if (houseLevel > 0) {
    propertyMortgageBtn.textContent = "Сначала убери филиалы";
  } else {
    propertyMortgageBtn.textContent = `Заложить за $${safeMortgagePrice}`;
  }

  if (ownerId !== String(myUserId)) {
    propertyBuildBtn.textContent = "Построить домик";
  } else if (isMortgaged) {
    propertyBuildBtn.textContent = "На залоге строить нельзя";
  } else if (!fullGroupOwned) {
    propertyBuildBtn.textContent = "Собери всю монополию";
  } else if (houseLevel >= 5) {
    propertyBuildBtn.textContent = "Максимум построено";
  } else if (Number(mePlayer?.money || 0) < safeHouseCost) {
    propertyBuildBtn.textContent = "Не хватает денег";
  } else {
    propertyBuildBtn.textContent = `Построить за $${safeHouseCost}`;
  }
}

function syncPropertyInfoModal() {
  if (!propertyInfoOverlay || propertyInfoOverlay.classList.contains("hidden")) return;
  renderPropertyInfoModal();
}

/* =========================================================
   TRADE HELPERS
========================================================= */

function getOwnedPropertiesByOwner(ownerId) {
  const board = Array.isArray(lastState?.board) ? lastState.board : [];
  return board
    .filter((cell) => cell.type === "property" && String(cell.ownerId || "") === String(ownerId || ""))
    .sort((a, b) => Number(a.pos) - Number(b.pos));
}

function getPlayerByUserId(userId) {
  return lastState?.players?.find((p) => String(p.userId || "") === String(userId || "")) || null;
}

function formatMoney(value) {
  return `$${Number(value || 0)}`;
}

function createTradeCreateModal() {
  if (tradeCreateOverlay) return;

  tradeCreateOverlay = document.createElement("div");
  tradeCreateOverlay.className = "game-modal-overlay hidden";
  tradeCreateOverlay.innerHTML = `
    <div class="game-modal" style="width:min(920px,100%)">
      <div class="game-modal-header">
        <h3 id="tradeCreateHeader">Обмен монополиями</h3>
      </div>
      <div class="game-modal-body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;">
          <div>
            <div style="font-weight:800;margin-bottom:10px;color:#79c0ff;">Ты отдаёшь</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              <label style="font-size:13px;color:#8b949e;">Деньги с твоей стороны</label>
              <input id="tradeMyMoneyInput" type="number" min="0" step="1" value="0"
                style="background:#0d1117;border:1px solid #30363d;border-radius:12px;padding:10px 12px;color:#c9d1d9;outline:none;">
            </div>
            <div id="myTradeList" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow:auto;"></div>
          </div>

          <div>
            <div id="targetTradeTitle" style="font-weight:800;margin-bottom:10px;color:#79c0ff;">Соперник отдаёт</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              <label style="font-size:13px;color:#8b949e;">Деньги со стороны соперника</label>
              <input id="tradeTargetMoneyInput" type="number" min="0" step="1" value="0"
                style="background:#0d1117;border:1px solid #30363d;border-radius:12px;padding:10px 12px;color:#c9d1d9;outline:none;">
            </div>
            <div id="targetTradeList" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow:auto;"></div>
          </div>
        </div>

        <div style="margin-top:16px;padding:12px;border:1px solid rgba(255,255,255,.06);border-radius:12px;background:rgba(255,255,255,.03);">
          <div style="font-weight:800;color:#79c0ff;margin-bottom:8px;">Предпросмотр сделки</div>
          <div id="tradePreviewText" class="game-modal-text">Выбери хотя бы что-то для обмена.</div>
        </div>
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="tradeCancelBtn">Закрыть</button>
        <button type="button" class="game-modal-btn confirm" id="tradeSendBtn" disabled>Отправить обмен</button>
      </div>
    </div>
  `;

  document.body.appendChild(tradeCreateOverlay);

  document.getElementById("tradeCancelBtn").addEventListener("click", hideTradeCreateModal);
  document.getElementById("tradeSendBtn").addEventListener("click", sendTradeOffer);

  document.getElementById("tradeMyMoneyInput").addEventListener("input", (e) => {
    myTradeMoney = Math.max(0, Number(e.target.value || 0));
    updateTradeCreatePreview();
  });

  document.getElementById("tradeTargetMoneyInput").addEventListener("input", (e) => {
    targetTradeMoney = Math.max(0, Number(e.target.value || 0));
    updateTradeCreatePreview();
  });
}

function createTradeIncomingModal() {
  if (tradeIncomingOverlay) return;

  tradeIncomingOverlay = document.createElement("div");
  tradeIncomingOverlay.className = "game-modal-overlay hidden";
  tradeIncomingOverlay.innerHTML = `
    <div class="game-modal" style="width:min(760px,100%)">
      <div class="game-modal-header">
        <h3>Предложение обмена</h3>
      </div>
      <div class="game-modal-body">
        <div id="tradeIncomingFrom" class="game-modal-title" style="font-size:20px;">—</div>
        <div id="tradeIncomingText" class="game-modal-text" style="margin-bottom:14px;">—</div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <div style="padding:12px;border:1px solid rgba(255,255,255,.08);border-radius:12px;background:rgba(255,255,255,.03);">
            <div style="font-size:12px;color:#8b949e;margin-bottom:6px;">Игрок отдаёт тебе</div>
            <div id="tradeIncomingGiveMoney" style="font-size:13px;color:#79c0ff;margin-bottom:8px;">—</div>
            <div id="tradeIncomingGiveList" style="display:flex;flex-direction:column;gap:6px;"></div>
          </div>

          <div style="padding:12px;border:1px solid rgba(255,255,255,.08);border-radius:12px;background:rgba(255,255,255,.03);">
            <div style="font-size:12px;color:#8b949e;margin-bottom:6px;">Ты отдаёшь ему</div>
            <div id="tradeIncomingTakeMoney" style="font-size:13px;color:#79c0ff;margin-bottom:8px;">—</div>
            <div id="tradeIncomingTakeList" style="display:flex;flex-direction:column;gap:6px;"></div>
          </div>
        </div>
      </div>
      <div class="game-modal-actions">
        <button type="button" class="game-modal-btn decline" id="tradeDeclineBtn">Отклонить</button>
        <button type="button" class="game-modal-btn confirm" id="tradeAcceptBtn">Принять</button>
      </div>
    </div>
  `;

  document.body.appendChild(tradeIncomingOverlay);

  document.getElementById("tradeDeclineBtn").addEventListener("click", () => {
    if (!pendingIncomingTrade) return;
    socket.emit("declineTradeOffer", {
      roomId,
      offerId: pendingIncomingTrade.offerId,
      userId: myUserId,
      username: myUsername
    });
    hideTradeIncomingModal();
  });

  document.getElementById("tradeAcceptBtn").addEventListener("click", () => {
    if (!pendingIncomingTrade) return;
    socket.emit("acceptTradeOffer", {
      roomId,
      offerId: pendingIncomingTrade.offerId,
      userId: myUserId,
      username: myUsername
    });
    hideTradeIncomingModal();
  });
}

function hideTradeCreateModal() {
  if (!tradeCreateOverlay) return;
  tradeCreateOverlay.classList.add("hidden");
  currentTradeTarget = null;
  selectedMyTradePositions = new Set();
  selectedTargetTradePositions = new Set();
  myTradeMoney = 0;
  targetTradeMoney = 0;
}

function hideTradeIncomingModal() {
  if (!tradeIncomingOverlay) return;
  tradeIncomingOverlay.classList.add("hidden");
  pendingIncomingTrade = null;
}

function toggleSetValue(setObj, value) {
  if (setObj.has(value)) setObj.delete(value);
  else setObj.add(value);
}

function renderTradePropertyButtons(container, properties, selectedSet, onToggle) {
  container.innerHTML = "";

  if (!properties.length) {
    const empty = document.createElement("div");
    empty.style.padding = "12px";
    empty.style.border = "1px solid rgba(255,255,255,.06)";
    empty.style.borderRadius = "12px";
    empty.style.background = "rgba(255,255,255,.03)";
    empty.style.color = "#8b949e";
    empty.textContent = "Нет монополий";
    container.appendChild(empty);
    return;
  }

  properties.forEach((cell) => {
    const active = selectedSet.has(Number(cell.pos));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.padding = "12px";
    btn.style.borderRadius = "12px";
    btn.style.border = active
      ? "2px solid #2ea043"
      : "1px solid rgba(255,255,255,.08)";
    btn.style.background = active
      ? "rgba(46,160,67,.14)"
      : "rgba(255,255,255,.03)";
    btn.style.color = "#f0f6fc";
    btn.style.cursor = "pointer";
    btn.style.textAlign = "left";
    btn.innerHTML = `
      <div style="font-weight:800;">${cell.title}</div>
      <div style="font-size:12px;color:#8b949e;margin-top:4px;">Позиция: ${cell.pos}</div>
    `;
    btn.addEventListener("click", () => onToggle(Number(cell.pos)));
    container.appendChild(btn);
  });
}

function updateTradeCreatePreview() {
  const sendBtn = document.getElementById("tradeSendBtn");
  const preview = document.getElementById("tradePreviewText");
  if (!sendBtn || !preview) return;

  const myTitles = [...selectedMyTradePositions].map((pos) => getCellData(pos).title);
  const hisTitles = [...selectedTargetTradePositions].map((pos) => getCellData(pos).title);

  const hasAny =
    myTitles.length > 0 ||
    hisTitles.length > 0 ||
    Number(myTradeMoney) > 0 ||
    Number(targetTradeMoney) > 0;

  sendBtn.disabled = !hasAny;

  const myPart = [
    myTitles.length ? `монополии: ${myTitles.join(", ")}` : null,
    Number(myTradeMoney) > 0 ? `деньги: ${formatMoney(myTradeMoney)}` : null
  ].filter(Boolean).join(" + ");

  const hisPart = [
    hisTitles.length ? `монополии: ${hisTitles.join(", ")}` : null,
    Number(targetTradeMoney) > 0 ? `деньги: ${formatMoney(targetTradeMoney)}` : null
  ].filter(Boolean).join(" + ");

  if (!hasAny) {
    preview.textContent = "Выбери хотя бы что-то для обмена.";
    return;
  }

  preview.textContent = `Ты отдаёшь [${myPart || "ничего"}], а получаешь [${hisPart || "ничего"}].`;
}

function rerenderTradeCreateLists() {
  if (!tradeCreateOverlay || !currentTradeTarget) return;

  const myList = document.getElementById("myTradeList");
  const hisList = document.getElementById("targetTradeList");
  const title = document.getElementById("targetTradeTitle");
  const header = document.getElementById("tradeCreateHeader");
  const myMoneyInput = document.getElementById("tradeMyMoneyInput");
  const hisMoneyInput = document.getElementById("tradeTargetMoneyInput");

  const myProps = getOwnedPropertiesByOwner(myUserId);
  const hisProps = getOwnedPropertiesByOwner(currentTradeTarget.userId);

  const mePlayer = getPlayerByUserId(myUserId);
  const targetPlayer = getPlayerByUserId(currentTradeTarget.userId);

  header.textContent = `Обмен с ${currentTradeTarget.username}`;
  title.textContent = `Игрок ${currentTradeTarget.username} отдаёт`;

  if (myMoneyInput) {
    myMoneyInput.max = String(Math.max(0, Number(mePlayer?.money || 0)));
    myMoneyInput.value = String(myTradeMoney);
  }

  if (hisMoneyInput) {
    hisMoneyInput.max = String(Math.max(0, Number(targetPlayer?.money || 0)));
    hisMoneyInput.value = String(targetTradeMoney);
  }

  renderTradePropertyButtons(myList, myProps, selectedMyTradePositions, (pos) => {
    toggleSetValue(selectedMyTradePositions, pos);
    rerenderTradeCreateLists();
  });

  renderTradePropertyButtons(hisList, hisProps, selectedTargetTradePositions, (pos) => {
    toggleSetValue(selectedTargetTradePositions, pos);
    rerenderTradeCreateLists();
  });

  updateTradeCreatePreview();
}

function openTradeCreateModal(targetPlayer) {
  if (!lastState || !targetPlayer) return;
  if (String(targetPlayer.userId || "") === String(myUserId || "")) return;
  if (lastState.winnerId) return;

  createTradeCreateModal();

  currentTradeTarget = {
    userId: String(targetPlayer.userId || ""),
    username: targetPlayer.username || "Игрок"
  };

  selectedMyTradePositions = new Set();
  selectedTargetTradePositions = new Set();
  myTradeMoney = 0;
  targetTradeMoney = 0;

  rerenderTradeCreateLists();
  tradeCreateOverlay.classList.remove("hidden");
}

function sendTradeOffer() {
  if (!currentTradeTarget) return;

  const payload = {
    roomId,
    fromUserId: myUserId,
    fromUsername: myUsername,
    toUserId: currentTradeTarget.userId,
    toUsername: currentTradeTarget.username,
    myPropertyPositions: [...selectedMyTradePositions],
    targetPropertyPositions: [...selectedTargetTradePositions],
    myMoney: Number(myTradeMoney || 0),
    targetMoney: Number(targetTradeMoney || 0)
  };

  socket.emit("sendTradeOffer", payload);
  hideTradeCreateModal();
}

function fillTradeList(container, titles) {
  container.innerHTML = "";
  if (!titles.length) {
    const item = document.createElement("div");
    item.style.color = "#8b949e";
    item.style.fontSize = "13px";
    item.textContent = "Без монополий";
    container.appendChild(item);
    return;
  }

  titles.forEach((title) => {
    const item = document.createElement("div");
    item.style.padding = "8px 10px";
    item.style.borderRadius = "10px";
    item.style.background = "rgba(255,255,255,.03)";
    item.style.border = "1px solid rgba(255,255,255,.05)";
    item.textContent = title;
    container.appendChild(item);
  });
}

function showIncomingTradeOffer(offer) {
  if (!offer) return;
  createTradeIncomingModal();

  pendingIncomingTrade = offer;

  const fromEl = document.getElementById("tradeIncomingFrom");
  const textEl = document.getElementById("tradeIncomingText");
  const giveMoneyEl = document.getElementById("tradeIncomingGiveMoney");
  const takeMoneyEl = document.getElementById("tradeIncomingTakeMoney");
  const giveListEl = document.getElementById("tradeIncomingGiveList");
  const takeListEl = document.getElementById("tradeIncomingTakeList");

  fromEl.textContent = `Игрок ${offer.fromUsername} предлагает обмен`;
  textEl.textContent = "Посмотри все условия сделки.";

  giveMoneyEl.textContent = `Деньги: ${formatMoney(offer.fromMoney || 0)}`;
  takeMoneyEl.textContent = `Деньги: ${formatMoney(offer.toMoney || 0)}`;

  fillTradeList(giveListEl, offer.fromPropertyTitles || []);
  fillTradeList(takeListEl, offer.toPropertyTitles || []);

  tradeIncomingOverlay.classList.remove("hidden");
}

/* =========================================================
   MONEY NOTIFICATIONS
========================================================= */

function getPlayerFromState(state, userId) {
  return state?.players?.find((p) => String(p.userId || "") === String(userId || "")) || null;
}

function getBoardCellFromState(state, pos) {
  return state?.board?.find((cell) => Number(cell.pos) === Number(pos)) || null;
}

function showStateMoneyNotifications(prevState, nextState) {
  if (!prevState || !nextState) return;

  const prevMe = getPlayerFromState(prevState, myUserId);
  const nextMe = getPlayerFromState(nextState, myUserId);
  if (!prevMe || !nextMe) return;

  const prevPending = prevState.pendingAction || null;
  const nextPending = nextState.pendingAction || null;
  const prevMoney = Number(prevMe.money || 0);
  const nextMoney = Number(nextMe.money || 0);
  const moneyDelta = nextMoney - prevMoney;

  const toastKey = [
    Number(nextState.totalMoves || 0),
    Number(nextMe.position || 0),
    prevMoney,
    nextMoney,
    prevPending?.type || "-",
    nextPending?.type || "-"
  ].join("|");

  if (toastKey === lastStateToastKey) return;

  let toast = null;

  if (!toast && prevPending?.type === "buy" && nextPending?.type !== "buy") {
    const boughtCell = getBoardCellFromState(nextState, prevPending.position);
    if (boughtCell?.ownerId && String(boughtCell.ownerId) === String(myUserId)) {
      toast = {
        type: "success",
        title: "Поле куплено",
        text: `Ты купил поле «${boughtCell.title}» за $${Number(boughtCell.price || prevPending.price || 0)}.`
      };
    }
  }

  if (!toast && moneyDelta > 0 && prevPending?.type === "debt" && !nextPending) {
    toast = {
      type: "success",
      title: "Долг закрыт",
      text: `Обязательство закрыто. Сейчас у тебя ${formatMoney(nextMoney)}.`
    };
  }

  if (toast) {
    lastStateToastKey = toastKey;
    showToast(toast);
  }
}

/* =========================================================
   HIGHLIGHT
========================================================= */

let lastHighlighted = new Set();

function clearHighlights() {
  if (!monoBoard) return;
  monoBoard.querySelectorAll(".mono-cell.path, .mono-cell.landed").forEach((el) => {
    el.classList.remove("path");
    el.classList.remove("landed");
  });
  lastHighlighted.clear();
}

function addPathHighlight(pos) {
  if (!monoBoard) return;
  const p = Number(pos) % PERIMETER;
  const cell = monoBoard.querySelector(`.mono-cell[data-pos="${p}"]`);
  if (!cell) return;
  cell.classList.add("path");
  lastHighlighted.add(p);
}

function setLandedHighlight(pos) {
  if (!monoBoard) return;
  const p = Number(pos) % PERIMETER;
  const cell = monoBoard.querySelector(`.mono-cell[data-pos="${p}"]`);
  if (!cell) return;
  cell.classList.add("landed");
  cell.classList.remove("path");
  lastHighlighted.add(p);
}

function highlightPath(fromPos, steps) {
  clearHighlights();
  const from = Number(fromPos) % PERIMETER;
  const s = Math.max(0, Number(steps) || 0);

  addPathHighlight(from);
  for (let i = 1; i <= s; i++) addPathHighlight((from + i) % PERIMETER);
  setLandedHighlight((from + s) % PERIMETER);
}

/* =========================================================
   BOARD
========================================================= */

function indexToGrid(pos) {
  if (pos === 0) return { rs: 12, cs: 12, rspan: 2, cspan: 2 };
  if (pos === 10) return { rs: 12, cs: 1, rspan: 2, cspan: 2 };
  if (pos === 20) return { rs: 1, cs: 1, rspan: 2, cspan: 2 };
  if (pos === 30) return { rs: 1, cs: 12, rspan: 2, cspan: 2 };

  if (pos >= 1 && pos <= 9) {
    const col = 12 - pos;
    return { rs: 12, cs: col, rspan: 2, cspan: 1 };
  }
  if (pos >= 11 && pos <= 19) {
    const row = 12 - (pos - 10);
    return { rs: row, cs: 1, rspan: 1, cspan: 2 };
  }
  if (pos >= 21 && pos <= 29) {
    const col = pos - 18;
    return { rs: 1, cs: col, rspan: 2, cspan: 1 };
  }
  const row = pos - 28;
  return { rs: row, cs: 12, rspan: 1, cspan: 2 };
}

function createCellContent(cellData, pos) {
  const content = document.createElement("div");
  content.className = "mono-content";
  content.style.position = "relative";
  content.style.height = "100%";

  if (cellData.color) {
    const stripe = document.createElement("div");
    stripe.className = "mono-stripe";
    stripe.style.background = cellData.color;
    content.appendChild(stripe);
  }

  const title = document.createElement("div");
  title.className = "mono-title";
  title.textContent = cellData.title || getDefaultCellTitle(pos);

  const imgBox = document.createElement("div");
  imgBox.className = "mono-image";

  if (cellData.image) {
    const img = document.createElement("img");
    img.src = cellData.image;
    img.alt = cellData.title || `Поле ${pos}`;
    img.loading = "lazy";
    img.onerror = () => {
      imgBox.innerHTML = `<span class="mono-placeholder">Нет фото</span>`;
      imgBox.classList.add("no-image");
    };
    imgBox.appendChild(img);
  } else {
    imgBox.classList.add("no-image");
    imgBox.innerHTML = `<span class="mono-placeholder">Нет фото</span>`;
  }

  const houseBadge = document.createElement("div");
  houseBadge.className = "mono-house-badges";
  houseBadge.style.fontSize = "12px";
  houseBadge.style.fontWeight = "800";
  houseBadge.style.color = "#facc15";
  houseBadge.style.margin = "4px 0";
  houseBadge.style.minHeight = "16px";
  houseBadge.textContent = "";

  const meta = document.createElement("div");
  meta.className = "mono-meta";
  meta.textContent = cellData.meta || `#${pos}`;

  content.appendChild(title);
  content.appendChild(imgBox);
  content.appendChild(houseBadge);
  content.appendChild(meta);

  return content;
}

function buildBoard() {
  if (!monoBoard) return;

  monoBoard.innerHTML = "";

  const center = document.createElement("div");
  center.className = "mono-center";
  center.style.gridRow = "3 / 12";
  center.style.gridColumn = "3 / 12";
  monoBoard.appendChild(center);

  for (let pos = 0; pos < PERIMETER; pos++) {
    const cellData = getCellData(pos);

    const cell = document.createElement("div");
    cell.className = "mono-cell";
    cell.dataset.pos = String(pos);
    cell.dataset.type = cellData.type || "default";
    cell.dataset.side = getCellSide(pos);
    cell.classList.add(`side-${getCellSide(pos)}`);
    cell.style.cursor = "pointer";
    cell.style.position = "relative";

    cell.addEventListener("click", () => openPropertyInfoModal(pos));

    if (pos === 0 || pos === 10 || pos === 20 || pos === 30) {
      cell.classList.add("corner");
    }

    const g = indexToGrid(pos);
    cell.style.gridRow = `${g.rs} / span ${g.rspan}`;
    cell.style.gridColumn = `${g.cs} / span ${g.cspan}`;

    cell.appendChild(createCellContent(cellData, pos));
    monoBoard.appendChild(cell);
  }
}

function applyBoardOwners(board, players = []) {
  if (!monoBoard || !Array.isArray(board)) return;

  monoBoard.querySelectorAll(".mono-cell").forEach((cellEl) => {
    cellEl.classList.remove("owned-cell", "owned-by-me");
    cellEl.style.removeProperty("--owner-color");
    cellEl.style.opacity = "1";

    const badge = cellEl.querySelector(".mono-house-badges");
    if (badge) badge.textContent = "";
  });

  board.forEach((cellState) => {
    const cellEl = monoBoard.querySelector(`.mono-cell[data-pos="${cellState.pos}"]`);
    if (!cellEl) return;

    const badge = cellEl.querySelector(".mono-house-badges");
    if (badge && cellState.type === "property") {
      const level = Number(cellState.houseLevel || 0);
      badge.textContent = level > 0 ? "★".repeat(level) : "";
    }

    if (cellState.mortgaged) {
      cellEl.style.opacity = "0.55";
    }

    if (!cellState.ownerId) return;

    cellEl.classList.add("owned-cell");
    if (String(cellState.ownerId) === String(myUserId)) {
      cellEl.classList.add("owned-by-me");
    }

    const ownerPlayer = players.find((p) => String(p.userId || "") === String(cellState.ownerId));
    const ownerColor = cellState.ownerColor || ownerPlayer?.color || "#58a6ff";
    cellEl.style.setProperty("--owner-color", ownerColor);
  });
}

/* =========================================================
   TOKENS
========================================================= */

function getCellCenter(pos) {
  if (!monoBoard) return { x: 0, y: 0 };
  const cell = monoBoard.querySelector(`.mono-cell[data-pos="${pos}"]`);
  if (!cell) return { x: 0, y: 0 };

  const boardRect = monoBoard.getBoundingClientRect();
  const rect = cell.getBoundingClientRect();

  return {
    x: rect.left - boardRect.left + rect.width / 2,
    y: rect.top - boardRect.top + rect.height / 2
  };
}

function ensureTokenEl(player) {
  if (!tokensLayer) return null;
  const uid = String(player?.userId || player?._id || player?.id || "");
  if (!uid) return null;

  if (tokenEls.has(uid)) return tokenEls.get(uid);

  const el = document.createElement("div");
  el.className = "token";
  el.dataset.userId = uid;
  el.style.background = player.color || "#58a6ff";
  tokensLayer.appendChild(el);
  tokenEls.set(uid, el);

  return el;
}

function setTokenPos(el, pos, offsetX = 0, offsetY = 0) {
  const { x, y } = getCellCenter(pos);
  el.style.left = `${x + offsetX}px`;
  el.style.top = `${y + offsetY}px`;
}

function renderTokens(players) {
  if (!tokensLayer || !monoBoard) return;

  players.forEach((p, idx) => {
    const el = ensureTokenEl(p);
    if (!el) return;

    el.style.background = p.color || "#58a6ff";
    el.style.opacity = p.bankrupt ? "0.35" : "1";

    const pos = Number(p.position ?? 0);
    const offsetX = (idx % 2) * 10 - 5;
    const offsetY = (Math.floor(idx / 2) % 2) * 10 - 5;

    setTokenPos(el, pos, offsetX, offsetY);
  });
}

function waitTransition(el, msFallback = 250) {
  return new Promise((resolve) => {
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener("transitionend", onEnd);
      resolve();
    };

    const onEnd = (e) => {
      if (e.propertyName === "left" || e.propertyName === "top") finish();
    };

    el.addEventListener("transitionend", onEnd);
    setTimeout(finish, msFallback);
  });
}

async function animatePlayerMove(playerBefore, idx, fromPos, steps) {
  const el = ensureTokenEl(playerBefore);
  if (!el) return;

  const offsetX = (idx % 2) * 10 - 5;
  const offsetY = (Math.floor(idx / 2) % 2) * 10 - 5;

  setTokenPos(el, fromPos, offsetX, offsetY);
  highlightPath(fromPos, 0);

  await new Promise((r) => requestAnimationFrame(r));

  for (let i = 1; i <= steps; i++) {
    const pos = (Number(fromPos) + i) % PERIMETER;
    addPathHighlight(pos);
    setTokenPos(el, pos, offsetX, offsetY);
    await waitTransition(el, 250);
  }

  setLandedHighlight((Number(fromPos) + steps) % PERIMETER);
}

/* =========================================================
   TIMER / PLAYERS
========================================================= */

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

function renderPlayers(players, turnIndex, board = []) {
  if (!playersList) return;
  playersList.innerHTML = "";

  players.forEach((p, idx) => {
    const ownedCount = board.filter((cell) => String(cell.ownerId || "") === String(p.userId || "")).length;
    const isMe = String(p.userId || "") === String(myUserId || "");

    const card = document.createElement("div");
    card.className = "player-card";
    if (isMe) card.classList.add("me");

    const img = document.createElement("img");
    img.className = "avatar";
    img.src = p.avatar || "/uploads/avatars/default.png";

    if (!isMe && !lastState?.winnerId) {
      img.style.cursor = "pointer";
      img.title = `Открыть обмен с ${p.username || "игроком"}`;
      img.addEventListener("click", () => openTradeCreateModal(p));
    }

    const meta = document.createElement("div");
    meta.className = "player-meta";

    const name = document.createElement("div");
    name.className = "player-name";
    name.textContent = `${p.username || "Игрок"}${p.bankrupt ? " (банкрот)" : ""}`;

    const money = document.createElement("div");
    money.className = "player-money";
    money.textContent = `$${p.money ?? 20000} • ${ownedCount} полей`;

    meta.appendChild(name);
    meta.appendChild(money);

    const badge = document.createElement("div");
    badge.className = "player-badge";
    badge.style.background = p.color || "#58a6ff";

    card.appendChild(img);
    card.appendChild(meta);
    card.appendChild(badge);

    if (isMe && !p.bankrupt && !lastState?.winnerId) {
      const surrenderBtn = document.createElement("button");
      surrenderBtn.type = "button";
      surrenderBtn.className = "player-surrender-btn";
      surrenderBtn.title = "Сдаться";
      surrenderBtn.textContent = "✕";

      surrenderBtn.addEventListener("click", (e) => {
        e.stopPropagation();

        openConfirmModal({
          title: "Сдаться?",
          subtitle: "Ты сразу станешь банкротом и вылетишь из матча.",
          text: "Это действие уже нельзя будет отменить.",
          confirmText: "Сдаться",
          cancelText: "Отмена",
          confirmVariant: "danger",
          icon: "danger",
          onConfirm: () => {
            socket.emit("surrenderGame", {
              roomId,
              userId: myUserId,
              username: myUsername
            });
          }
        });
      });

      card.appendChild(surrenderBtn);
    }

    if (idx === turnIndex && !lastState?.winnerId) card.style.outline = "2px solid #58a6ff";
    if (p.bankrupt) card.style.opacity = "0.55";

    playersList.appendChild(card);
  });
}

function isMyTurnByState(state) {
  const current = state?.players?.[state?.turnIndex];
  if (!current) return false;

  return (
    String(current.userId || "") === String(myUserId || "") ||
    (myUsername && String(current.username || "") === String(myUsername))
  );
}

function updateTurnInfo(state) {
  if (!state || !rollBtn) return;

  const current = state.players?.[state.turnIndex] || null;
  const currentName = current?.username || "—";

  if (turnHintEl) {
    if (state.winnerId) {
      const winner = state.players?.find((p) => String(p.userId || "") === String(state.winnerId));
      turnHintEl.textContent = winner ? `Победитель: ${winner.username}` : "Игра завершена";
    } else if (state.auctionState?.active) {
      turnHintEl.textContent = `Идёт аукцион: ${state.auctionState.title || "Поле"}`;
    } else if (state.pendingAction?.type === "debt" && String(state.pendingAction.userId || "") === String(myUserId)) {
      turnHintEl.textContent = "Сначала погаси долг";
    } else {
      turnHintEl.textContent = current ? `Сейчас ход: ${currentName}` : "Загрузка...";
    }
  }

  rollBtn.disabled =
    rollLocked ||
    isAnimatingMove ||
    Boolean(state.pendingAction) ||
    Boolean(state.auctionState?.active) ||
    Boolean(state.winnerId) ||
    !isMyTurnByState(state);
}

function lockRollButton() {
  rollLocked = true;
  if (rollUnlockTimer) clearTimeout(rollUnlockTimer);
  rollUnlockTimer = setTimeout(() => {
    rollLocked = false;
    updateTurnInfo(lastState);
  }, 4000);
  updateTurnInfo(lastState);
}

function unlockRollButton() {
  rollLocked = false;
  if (rollUnlockTimer) {
    clearTimeout(rollUnlockTimer);
    rollUnlockTimer = null;
  }
  updateTurnInfo(lastState);
}

/* =========================================================
   CHAT / LOG
========================================================= */

function nowTime() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function pushMessage(container, { who, text }) {
  if (!container) return;

  const el = document.createElement("div");
  el.className = "msg";

  const top = document.createElement("div");
  top.className = "top";

  const whoEl = document.createElement("div");
  whoEl.className = "who";
  whoEl.textContent = who || "—";

  const timeEl = document.createElement("div");
  timeEl.className = "time";
  timeEl.textContent = nowTime();

  top.appendChild(whoEl);
  top.appendChild(timeEl);

  const body = document.createElement("div");
  body.className = "text";
  body.textContent = text || "";

  el.appendChild(top);
  el.appendChild(body);

  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
}

function logGame(text) {
  pushMessage(logMessages, { who: "Игра", text });
}

/* =========================================================
   SOCKET BASIC LISTENERS
========================================================= */

socket.on("gameChat", ({ username, text }) => {
  if (username === me?.username || username === myUsername) return;
  pushMessage(chatMessages, { who: username, text });
});

socket.on("gameLog", ({ text }) => {
  if (!text) return;
  logGame(text);
});

socket.on("gameActionError", ({ text }) => {
  if (!text) return;
  logGame(`Ошибка: ${text}`);
  showToast({
    type: "error",
    title: "Игровое действие",
    text
  });
  unlockRollButton();
});

socket.on("buyOffer", ({ title, price }) => {
  pendingBuyOfferData = { title, price };
  shouldOpenBuyAfterAnimation = true;
});

socket.on("gameTradeOffer", (offer) => {
  showIncomingTradeOffer(offer);
  showToast({
    type: "info",
    title: "Новая сделка",
    text: `Игрок ${offer?.fromUsername || "Игрок"} отправил тебе предложение обмена.`
  });
});

socket.on("gameTradeOffersSync", ({ offers }) => {
  if (Array.isArray(offers) && offers.length > 0) {
    showIncomingTradeOffer(offers[0]);
  }
});

socket.on("gameFinished", (finishData) => {
  showEndGameModalFromFinishData(finishData);
});

/* =========================================================
   SOCKET
========================================================= */

function joinGameRoomSafe() {
  if (!roomId) return;

  socket.emit("joinGameRoom", {
    roomId,
    userId: myUserId,
    username: myUsername
  });
}

socket.on("connect", () => {
  joinGameRoomSafe();
});

socket.io.on("reconnect", () => {
  joinGameRoomSafe();
});

if (backToLobbyBtn) {
  backToLobbyBtn.addEventListener("click", () => {
    openConfirmModal({
      title: "Вернуться в лобби?",
      subtitle: "Страница игры будет закрыта.",
      text: "Ты выйдешь из текущего игрового окна и вернёшься обратно в лобби.",
      confirmText: "Вернуться",
      cancelText: "Остаться",
      confirmVariant: "primary",
      icon: "info",
      onConfirm: () => {
        goToLobby();
      }
    });
  });
}

if (rollBtn) {
  rollBtn.addEventListener("click", () => {
    if (!lastState) return;
    if (rollLocked || isAnimatingMove) return;
    if (!isMyTurnByState(lastState)) return;
    if (lastState.pendingAction || lastState.auctionState?.active || lastState.winnerId) return;

    lockRollButton();
    hideBuyModal();
    hideDebtModal();
    pendingBuyOfferData = null;
    shouldOpenBuyAfterAnimation = false;

    socket.emit("rollDice", {
      roomId,
      userId: myUserId,
      username: myUsername
    });
  });
}

socket.on("diceRolled", ({ dice1, dice2 }) => {
  const total = Number(dice1 || 0) + Number(dice2 || 0);
  lastDiceTotal = total;

  if (diceResult) {
    diceResult.textContent = `🎲 ${dice1} + ${dice2} = ${total}`;
  }
});

socket.on("gameState", async (state) => {
  if (!state) return;

  if (isAnimatingMove) {
    queuedLatestState = state;
    return;
  }

  await applyIncomingState(state);
});

/* =========================================================
   PENDING ACTIONS / DEBT UI
========================================================= */

function syncPendingActionUI(state) {
  const pendingAction = state?.pendingAction || null;

  if (!pendingAction || String(pendingAction.userId || "") !== String(myUserId || "")) {
    hideBuyModal();
    hideDebtModal();
    pendingBuyOfferData = null;
    shouldOpenBuyAfterAnimation = false;

    if (debtAssetsOverlay && !debtAssetsOverlay.classList.contains("hidden")) {
      hideDebtAssetsModal();
    }
    return;
  }

  if (pendingAction.type === "debt") {
    hideBuyModal();
    showDebtModal(pendingAction);

    if (debtAssetsOverlay && !debtAssetsOverlay.classList.contains("hidden")) {
      renderDebtAssetsModal();
    }
    return;
  }

  if (pendingAction.type !== "buy") {
    hideBuyModal();
  }
}

async function applyIncomingState(state) {
  const prev = lastState ? structuredClone(lastState) : null;
  lastState = state;

  if (modeLabel) modeLabel.textContent = state.mode || "—";
  if (totalMovesEl) totalMovesEl.textContent = String(state.totalMoves || 0);
  if (totalRoundsEl) totalRoundsEl.textContent = String(state.totalRounds || 0);

  startTimer(state.startedAt);
  renderPlayers(state.players || [], state.turnIndex || 0, state.board || []);
  applyBoardOwners(state.board || [], state.players || []);

  const moved =
    prev?.players?.length &&
    state.players?.length &&
    Number(state.totalMoves || 0) > Number(prev.totalMoves || 0);

  if (moved) {
    const moverPrev = prev.players?.[prev.turnIndex];
    const moverId = String(moverPrev?.userId || "");
    const moverNowIndex = state.players.findIndex((p) => String(p.userId || "") === String(moverId));

    if (moverPrev && moverNowIndex !== -1) {
      const moverNow = state.players[moverNowIndex];
      const fromPos = Number(moverPrev.position ?? 0);

      let steps;
      if (Number.isFinite(lastDiceTotal) && lastDiceTotal > 0) {
        steps = lastDiceTotal;
      } else {
        const toPos = Number(moverNow.position ?? 0);
        steps = (toPos - fromPos + PERIMETER) % PERIMETER;
      }

      try {
        isAnimatingMove = true;
        updateTurnInfo(state);

        renderTokens(prev.players || []);
        await animatePlayerMove(moverPrev, moverNowIndex, fromPos, steps);

        renderTokens(state.players || []);
        setLandedHighlight(Number(moverNow.position ?? 0));
      } finally {
        isAnimatingMove = false;
        lastDiceTotal = null;
      }
    } else {
      renderTokens(state.players || []);
    }
  } else {
    renderTokens(state.players || []);

    if (lastHighlighted.size === 0) {
      const current = state.players?.[state.turnIndex];
      if (current) {
        clearHighlights();
        setLandedHighlight(current.position ?? 0);
      }
    }
  }

  syncPendingActionUI(state);
  syncAuctionModal(state);
  syncPropertyInfoModal();
  showStateMoneyNotifications(prev, state);

  if (shouldOpenBuyAfterAnimation && !state.auctionState?.active) {
    flushPendingBuyOfferIfNeeded();
  }

  if (queuedLatestState) {
  const nextState = queuedLatestState;
  queuedLatestState = null;
  unlockRollButton();
  updateTurnInfo(state);
  tryShowFinishFromState(state);
  await applyIncomingState(nextState);
  return;
}


  unlockRollButton();
updateTurnInfo(state);
tryShowFinishFromState(state);


  if (tradeCreateOverlay && !tradeCreateOverlay.classList.contains("hidden") && currentTradeTarget) {
    rerenderTradeCreateLists();
  }

  if (debtAssetsOverlay && !debtAssetsOverlay.classList.contains("hidden")) {
    renderDebtAssetsModal();
  }
}

/* =========================================================
   INIT
========================================================= */

chatForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = (chatInput?.value || "").trim();
  if (!text || !roomId) return;

  const username = me?.username || myUsername || "Игрок";
  pushMessage(chatMessages, { who: username, text });

  socket.emit("gameChat", { roomId, username, text });
  chatInput.value = "";
});

buildBoard();
createGameModal();
createAuctionModal();
createPropertyInfoModal();
createTradeCreateModal();
createTradeIncomingModal();
ensureDebtModal();
ensureDebtAssetsModal();
ensureEndGameModal();

window.addEventListener("resize", () => {
  if (lastState?.players) renderTokens(lastState.players);
});