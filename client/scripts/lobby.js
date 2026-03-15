const socket = io();

/* =========================
   AUTH / USER
========================= */
const user = JSON.parse(localStorage.getItem("user") || "null");
const token = localStorage.getItem("token");

if (!token || !user) {
  window.location.href = "login.html";
}

const myId = String(user?.id || user?._id || "");

if (!myId) {
  localStorage.clear();
  window.location.href = "login.html";
}

/* =========================
   DOM
========================= */
const usernameDisplay = document.getElementById("username-display");
const userAvatar = document.getElementById("user-avatar");
const logoutBtn = document.getElementById("logout-btn");

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");
const onlineCountEl = document.getElementById("online-count");

const waitingGamesEl = document.getElementById("waiting-games");
const lobbiesList = document.getElementById("lobbies-list");

const createModal = document.getElementById("createModal");
const openCreateModalBtn = document.getElementById("openCreateModal");
const closeModalBtn = document.getElementById("closeModal");
const confirmCreateBtn = document.getElementById("confirmCreate");

const gameModeSelect = document.getElementById("gameMode");
const playerCountSelect = document.getElementById("playerCount");
const privateRoomCheckbox = document.getElementById("privateRoom");
const autoStartCheckbox = document.getElementById("autoStart");

/* =========================
   INIT PROFILE
========================= */
usernameDisplay.textContent = user?.username || "Гость";
userAvatar.src = user?.avatar || "/uploads/avatars/default.png";

logoutBtn.addEventListener("click", () => {
  localStorage.clear();
  window.location.href = "login.html";
});

/* =========================
   HELPERS
========================= */
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };
    return map[char];
  });
}

function prettyMode(mode) {
  if (mode === "classic") return "Обычная";
  if (mode === "fast") return "Быстрая";
  if (mode === "retro") return "Ретро";
  return mode || "Игра";
}

function clearWelcomeIfNeeded() {
  const onlyWelcome =
    chatMessages.children.length === 1 &&
    chatMessages.textContent.includes("Добро пожаловать в чат!");

  if (onlyWelcome) {
    chatMessages.innerHTML = "";
  }
}

function renderChatMessage(msg) {
  if (!msg || !msg.text) return;

  const div = document.createElement("div");
  div.className = "chat-msg";

  const username = escapeHtml(msg.username || "Гость");
  const text = escapeHtml(msg.text || "");
  const time = escapeHtml(msg.time || "");

  div.innerHTML = `
    <strong>${username}</strong>${time ? ` <span style="opacity:.6;font-size:12px;">${time}</span>` : ""}
    <div>${text}</div>
  `;

  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function createAvatarHtml(src) {
  const safeSrc = escapeHtml(src || "/uploads/avatars/default.png");
  return `<img src="${safeSrc}" class="lobby-avatar-small" alt="avatar">`;
}

function createEmptySlotHtml() {
  return `<div class="lobby-avatar-empty"></div>`;
}

function renderRooms(rooms) {
  lobbiesList.innerHTML = "";

  const publicRooms = (rooms || []).filter((room) => !room.isPrivate);
  waitingGamesEl.textContent = String(publicRooms.length);

  publicRooms.forEach((room) => {
    const div = document.createElement("div");
    div.className = "lobby-card";

    const players = Array.isArray(room.players) ? room.players : [];
    const maxPlayers = Number(room.maxPlayers) || 0;

    const avatarsHTML = [];

    players.forEach((player) => {
      avatarsHTML.push(createAvatarHtml(player.avatar));
    });

    const emptySlots = Math.max(0, maxPlayers - players.length);
    for (let i = 0; i < emptySlots; i += 1) {
      avatarsHTML.push(createEmptySlotHtml());
    }

    const isCreator =
      Boolean(room.creator?.userId) &&
      String(room.creator.userId) === myId;

    const amInRoom = players.some(
      (player) => player?.userId && String(player.userId) === myId
    );

    let buttons = "";

    if (isCreator) {
      if (!room.autoStart) {
        buttons += `<button class="start-btn" type="button">Начать</button>`;
      }
      buttons += `<button class="delete-btn" type="button">Удалить</button>`;
    } else if (!amInRoom && players.length < maxPlayers) {
      buttons += `<button class="join-btn" type="button">Войти</button>`;
    }

    div.innerHTML = `
      <div class="lobby-info">
        <h4>
          ${escapeHtml(prettyMode(room.mode))}
          <span style="opacity:.6;font-weight:400;">
            (${players.length}/${maxPlayers})
          </span>
        </h4>
        <div class="lobby-avatars">${avatarsHTML.join("")}</div>
      </div>
      <div class="lobby-buttons">${buttons}</div>
    `;

    const joinBtn = div.querySelector(".join-btn");
    if (joinBtn) {
      joinBtn.addEventListener("click", () => {
        socket.emit("joinRoom", {
          roomId: room._id,
          user: {
            userId: myId,
            username: user.username,
            avatar: user.avatar || "/uploads/avatars/default.png"
          }
        });
      });
    }

    const startBtn = div.querySelector(".start-btn");
    if (startBtn) {
      startBtn.addEventListener("click", () => {
        socket.emit("manualStart", {
          roomId: room._id,
          userId: myId
        });
      });
    }

    const deleteBtn = div.querySelector(".delete-btn");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", () => {
        socket.emit("deleteRoom", {
          roomId: room._id,
          userId: myId
        });
      });
    }

    lobbiesList.appendChild(div);
  });
}

/* =========================
   CHAT
========================= */
chatForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const text = chatInput.value.trim();
  if (!text) return;

  socket.emit("chatMessage", {
    username: user.username || "Гость",
    text
  });

  chatInput.value = "";
  chatInput.focus();
});

socket.on("chatHistory", (messages) => {
  chatMessages.innerHTML = "";

  if (!Array.isArray(messages) || messages.length === 0) {
    chatMessages.innerHTML = `<div class="chat-msg">Добро пожаловать в чат!</div>`;
    return;
  }

  messages.forEach((msg) => renderChatMessage(msg));
});

socket.on("chatMessage", (msg) => {
  clearWelcomeIfNeeded();
  renderChatMessage(msg);
});

socket.on("onlineUpdate", (count) => {
  onlineCountEl.textContent = String(count || 0);
});

/* =========================
   MODAL
========================= */
openCreateModalBtn.addEventListener("click", () => {
  createModal.style.display = "flex";
});

closeModalBtn.addEventListener("click", () => {
  createModal.style.display = "none";
});

createModal.addEventListener("click", (event) => {
  if (event.target === createModal) {
    createModal.style.display = "none";
  }
});

confirmCreateBtn.addEventListener("click", () => {
  socket.emit("createRoom", {
    mode: gameModeSelect.value,
    maxPlayers: parseInt(playerCountSelect.value, 10),
    isPrivate: privateRoomCheckbox.checked,
    autoStart: autoStartCheckbox.checked,
    userId: myId,
    username: user.username,
    avatar: user.avatar || "/uploads/avatars/default.png"
  });

  createModal.style.display = "none";
});

/* =========================
   ROOMS
========================= */
socket.on("roomsList", (rooms) => {
  renderRooms(rooms);
});

/* =========================
   START GAME
========================= */
socket.on("startGame", (data) => {
  const roomId =
    typeof data === "string"
      ? data
      : data?.roomId || data?._id || data?.id;

  if (!roomId) {
    alert("Ошибка: roomId не пришёл");
    return;
  }

  window.location.href = `game.html?room=${encodeURIComponent(String(roomId))}`;
});