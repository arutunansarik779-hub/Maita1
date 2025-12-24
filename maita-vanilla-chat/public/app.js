// Maita — vanilla frontend
// Talks to /api/* endpoints on the same server.

const $ = (sel) => document.querySelector(sel);

const messagesEl = $("#messages");
const inputEl = $("#input");
const sendBtn = $("#sendBtn");
const newChatBtn = $("#newChatBtn");
const exportBtn = $("#exportBtn");
const statusText = $("#statusText");
const noteEl = $("#note");
const chipsEl = $("#chips");

const LS_KEY = "maita_conversation_id";

let conversationId = null;
let currentLang = "ru";
let sending = false;

// -------------------------
// Language helpers
// -------------------------
function detectLang(text) {
  const cyr = (text.match(/[А-Яа-яЁё]/g) || []).length;
  const lat = (text.match(/[A-Za-z]/g) || []).length;
  if (cyr === 0 && lat === 0) return "unknown";
  return cyr >= lat ? "ru" : "en";
}

function setLang(lang) {
  if (lang === "unknown") return;
  currentLang = lang;
  if (currentLang === "en") {
    noteEl.textContent =
      "I’m not a clinician and I’m not a substitute for therapy. If there’s a risk of harm to yourself/others, contact local emergency services.";
    sendBtn.textContent = "Send";
    newChatBtn.textContent = "New chat";
    exportBtn.textContent = "Export";
    inputEl.placeholder = "Write a message… / Напишите сообщение…";
  } else {
    noteEl.textContent =
      "Я не врач и не заменяю терапию. Если есть риск причинить себе/другим вред — обратитесь в экстренные службы.";
    sendBtn.textContent = "Отправить";
    newChatBtn.textContent = "Новый чат";
    exportBtn.textContent = "Экспорт";
    inputEl.placeholder = "Напишите сообщение… / Write a message…";
  }
}

// -------------------------
// UI helpers
// -------------------------
function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function createMessageNode({ role, content, ts }) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role === "user" ? "user" : "assistant"}`;

  if (role !== "user") {
    const av = document.createElement("div");
    av.className = "mini-avatar";
    av.textContent = "🧠";
    wrap.appendChild(av);
  }

  const bubbleWrap = document.createElement("div");
  bubbleWrap.style.display = "flex";
  bubbleWrap.style.flexDirection = "column";
  bubbleWrap.style.gap = "4px";

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = role === "user" ? (currentLang === "en" ? "You" : "Вы") : "Maita";
  if (ts) meta.textContent += ` • ${formatTime(ts)}`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content || "";

  // assistant: show meta above bubble; user: meta aligned right but still above bubble
  bubbleWrap.appendChild(meta);
  bubbleWrap.appendChild(bubble);

  wrap.appendChild(bubbleWrap);
  return { wrap, bubble };
}

function createTypingNode() {
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";

  const av = document.createElement("div");
  av.className = "mini-avatar";
  av.textContent = "🧠";
  wrap.appendChild(av);

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = "Maita";

  const typing = document.createElement("div");
  typing.className = "typing";
  typing.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';

  const col = document.createElement("div");
  col.style.display = "flex";
  col.style.flexDirection = "column";
  col.style.gap = "4px";
  col.appendChild(meta);
  bubble.appendChild(typing);
  col.appendChild(bubble);

  wrap.appendChild(col);
  return { wrap, bubble };
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setStatus(text) {
  statusText.textContent = text;
}

// Typewriter (human-like feel)
async function typeText(bubbleEl, text) {
  const MAX = 900; // avoid very slow long typing
  if (!text) return;

  if (text.length > MAX) {
    bubbleEl.textContent = text;
    return;
  }

  bubbleEl.textContent = "";
  const chunk = 3; // chars per tick
  const delay = 14; // ms

  for (let i = 0; i < text.length; i += chunk) {
    bubbleEl.textContent = text.slice(0, i + chunk);
    scrollToBottom();
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, delay));
  }
}

// -------------------------
// API helpers
// -------------------------
async function api(path, data) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data || {}),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.error || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json;
}

async function fetchHistory(id) {
  const res = await fetch(`/api/history?conversationId=${encodeURIComponent(id)}`);
  const json = await res.json().catch(() => ({}));
  return json.messages || [];
}

async function ensureConversation() {
  let id = localStorage.getItem(LS_KEY);
  if (!id) {
    setStatus("starting…");
    const out = await api("/api/new", {});
    id = out.conversationId;
    localStorage.setItem(LS_KEY, id);
  }
  conversationId = id;
}

// -------------------------
// Main flow
// -------------------------
async function loadAndRenderHistory() {
  messagesEl.innerHTML = "";
  setStatus("loading…");

  const msgs = await fetchHistory(conversationId);
  if (!msgs.length) {
    // If server doesn't know this id (e.g., data wiped), create a new chat
    localStorage.removeItem(LS_KEY);
    conversationId = null;
    await ensureConversation();
    return loadAndRenderHistory();
  }

  // detect language from last user message
  const lastUser = [...msgs].reverse().find((m) => m.role === "user" && m.content);
  if (lastUser) setLang(detectLang(lastUser.content));

  for (const m of msgs) {
    const { wrap } = createMessageNode(m);
    messagesEl.appendChild(wrap);
  }

  setStatus("online");
  scrollToBottom();
}

async function sendMessage() {
  if (sending) return;

  const text = (inputEl.value || "").trim();
  if (!text) return;

  // Update UI language by user's message
  setLang(detectLang(text));

  // Render user message immediately
  const userNode = createMessageNode({
    role: "user",
    content: text,
    ts: Date.now(),
  });
  messagesEl.appendChild(userNode.wrap);
  scrollToBottom();

  inputEl.value = "";
  autoResize();
  inputEl.focus();

  // Typing indicator
  const typingNode = createTypingNode();
  messagesEl.appendChild(typingNode.wrap);
  scrollToBottom();

  sending = true;
  setStatus(currentLang === "en" ? "thinking…" : "думаю…");

  try {
    const out = await api("/api/chat", {
      conversationId,
      message: text,
    });

    conversationId = out.conversationId || conversationId;
    localStorage.setItem(LS_KEY, conversationId);

    // Update lang from server (optional)
    if (out?.meta?.lang) setLang(out.meta.lang);

    // Replace typing with assistant message
    typingNode.wrap.remove();

    const assistantNode = createMessageNode({
      role: "assistant",
      content: "",
      ts: Date.now(),
    });
    messagesEl.appendChild(assistantNode.wrap);
    scrollToBottom();

    await typeText(assistantNode.bubble, out.reply || "");

    setStatus("online");
  } catch (e) {
    typingNode.wrap.remove();
    const errText =
      currentLang === "en"
        ? `Sorry — something went wrong: ${e.message}`
        : `Упс — произошла ошибка: ${e.message}`;

    const assistantNode = createMessageNode({
      role: "assistant",
      content: errText,
      ts: Date.now(),
    });
    messagesEl.appendChild(assistantNode.wrap);
    setStatus("offline");
    scrollToBottom();
  } finally {
    sending = false;
  }
}

// Export chat as text
async function exportChat() {
  try {
    const msgs = await fetchHistory(conversationId);
    const lines = msgs.map((m) => {
      const who = m.role === "user" ? "USER" : "ASSISTANT";
      return `[${who}] ${m.content}`;
    });

    const blob = new Blob([lines.join("\n\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `maita-chat-${conversationId.slice(0, 8)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {
    alert(e.message);
  }
}

async function newChat() {
  try {
    setStatus("starting…");
    const out = await api("/api/new", {});
    localStorage.setItem(LS_KEY, out.conversationId);
    conversationId = out.conversationId;
    await loadAndRenderHistory();
  } catch (e) {
    alert(e.message);
  }
}

// Auto-resize textarea
function autoResize() {
  inputEl.style.height = "auto";
  inputEl.style.height = Math.min(inputEl.scrollHeight, 140) + "px";
}

// -------------------------
// Events
// -------------------------
sendBtn.addEventListener("click", sendMessage);

inputEl.addEventListener("input", autoResize);

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

newChatBtn.addEventListener("click", newChat);
exportBtn.addEventListener("click", exportChat);

chipsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  const text = btn.getAttribute("data-text") || "";
  inputEl.value = text;
  autoResize();
  inputEl.focus();
});

// -------------------------
// Init
// -------------------------
(async function init() {
  try {
    await ensureConversation();
    await loadAndRenderHistory();
    inputEl.focus();
    autoResize();
  } catch (e) {
    setStatus("offline");
    const msg = `Server error: ${e.message}`;
    const node = createMessageNode({ role: "assistant", content: msg, ts: Date.now() });
    messagesEl.appendChild(node.wrap);
  }
})();
