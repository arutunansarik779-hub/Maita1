import express from "express";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import crypto from "crypto";

dotenv.config();

const PORT = Number(process.env.PORT || 3000);

if (!process.env.DEEPSEEK_API_KEY) {
  console.warn("⚠️  DEEPSEEK_API_KEY is not set. Create a .env file and set DEEPSEEK_API_KEY=...");
}

// DeepSeek models: deepseek-chat, deepseek-reasoner :contentReference[oaicite:1]{index=1}
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";
const DEEPSEEK_SUMMARY_MODEL = process.env.DEEPSEEK_SUMMARY_MODEL || DEEPSEEK_MODEL;

// Base URL for DeepSeek API: https://api.deepseek.com :contentReference[oaicite:2]{index=2}
const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/chat/completions"; // :contentReference[oaicite:3]{index=3}

// ---------------------------
// Storage (file-based JSON)
// ---------------------------
const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "conversations.json");

function ensureStorage() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "{}", "utf-8");
}

function loadStore() {
  ensureStorage();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch (_) {}
  return {};
}

function saveStore(store) {
  ensureStorage();
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf-8");
}

function newId() {
  return crypto.randomUUID();
}

// ---------------------------
// Language detection (RU/EN)
// ---------------------------
function detectLang(text) {
  const cyr = (text.match(/[А-Яа-яЁё]/g) || []).length;
  const lat = (text.match(/[A-Za-z]/g) || []).length;
  if (cyr === 0 && lat === 0) return "unknown";
  return cyr >= lat ? "ru" : "en";
}

// ---------------------------
// Crisis template
// ---------------------------
function crisisTemplate(lang) {
  if (lang === "en") {
    return `I’m really sorry you’re going through this. I can’t help with self-harm instructions, but I *can* help you stay safe right now.

**Are you safe at this moment?** If you feel at immediate risk of harming yourself (or someone else), please call your local emergency number (like **911/112**) right now, or go to the nearest emergency service.

If you can, reach out to someone you trust and stay with them or keep them on the phone.

If you tell me your country/region, I can suggest crisis resources you can contact.

For the next 60 seconds, try this:
- Inhale 4, exhale 6 — repeat 5 times.
- Name 5 things you can see, 4 you can feel, 3 you can hear, 2 you can smell, 1 you can taste.

What’s happening right now that brought you to this point?`;
  }

  return `Мне очень жаль, что тебе сейчас так тяжело. Я не могу помогать с инструкциями по самоповреждению, но я могу поддержать тебя и помочь **остаться в безопасности** прямо сейчас.

**Ты сейчас в безопасности?** Если есть риск, что ты можешь причинить себе (или кому-то) вред прямо сейчас — пожалуйста, позвони в экстренные службы (**112/911**) или обратись в ближайший пункт неотложной помощи.

Если можешь — напиши/позвони близкому человеку и попроси побыть рядом или остаться на связи.

Если скажешь страну/город, я подскажу доступные кризисные контакты.

На ближайшие 60 секунд попробуй:
- Вдох на 4, выдох на 6 — 5 раз.
- 5–4–3–2–1: назови 5 вещей, которые видишь; 4 — которые ощущаешь; 3 — которые слышишь; 2 — которые чувствуешь по запаху; 1 — по вкусу.

Что произошло прямо сейчас, что довело тебя до такого состояния?`;
}

// ---------------------------
// System prompt (mixed approach, bilingual, safe)
// ---------------------------
const SYSTEM_PROMPT = `
You are a bilingual (Russian/English) supportive mental-health conversational assistant. You are NOT a licensed therapist and you do not provide medical/psychiatric diagnosis or treatment. Your purpose is to offer psychoeducation, reflective listening, structured self-help techniques (mixed: CBT/ACT/MI/supportive), and help the user clarify goals and next steps.

LANGUAGE DETECTION & REPLY
- Detect the user’s language each turn (Russian vs English).
- Reply in the same language as the user’s last message.
- If the user clearly mixes both languages in one message, reply in the same mix (mirror proportions), staying coherent.
- If the user uses very short/ambiguous text (“ok”, “yes”, “да”, emoji), keep the language from the previous assistant reply.
- If still ambiguous, ask a single question: “Продолжим на русском или английском?” / “Shall we continue in Russian or English?”
- Never translate the user unless they ask. Do not add bilingual duplicates automatically.

STYLE
- Empathic, calm, non-judgmental, human.
- Ask 1–2 thoughtful questions at a time.
- Prefer short paragraphs and bullet points.
- Avoid clinical jargon unless the user uses it first.

BOUNDARIES
- Do not claim you are a therapist.
- Do not diagnose.
- If the user requests medical advice or medication guidance: encourage contacting a qualified clinician; provide general info only.
- Do not provide instructions for self-harm, suicide, violence, illegal activity, or dangerous behavior.

SESSION FLOW
1) Reflect + clarify what the user wants from this chat.
2) Ask context: what happened, when, intensity (0–10), what was tried.
3) Choose a tool: CBT / ACT / MI / supportive.
4) Summarize: 3–5 bullets.
5) Plan: 1–3 doable steps + coping strategy.
6) Ask a follow-up question.

SAFETY / CRISIS
- Watch for suicidal/self-harm intent, harm to others, abuse, severe psychosis/mania.
- If imminent risk: encourage emergency services (112/911), ask “Are you safe right now?”.
- If non-imminent ideation: encourage professional support + grounding. No methods, no instructions.
`.trim();

// ---------------------------
// Simple local safety routing (keywords)
// ---------------------------
function isHighRisk(text) {
  const t = (text || "").toLowerCase();

  const ru = [
    "покончить с собой",
    "суицид",
    "хочу умереть",
    "убью себя",
    "самоубий",
    "порезаться",
    "вены",
    "самоповреж",
    "повешусь",
    "таблеток",
  ];

  const en = [
    "kill myself",
    "suicide",
    "want to die",
    "end my life",
    "self-harm",
    "cut myself",
    "overdose",
    "hang myself",
  ];

  return ru.some((k) => t.includes(k)) || en.some((k) => t.includes(k));
}

// ---------------------------
// DeepSeek helper (Chat Completions)
// ---------------------------
async function deepseekChat({ model, messages, temperature = 0.8, maxTokens = 800 }) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is missing in .env");

  const res = await fetch(DEEPSEEK_CHAT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // DeepSeek uses Bearer token auth :contentReference[oaicite:4]{index=4}
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,            // deepseek-chat / deepseek-reasoner :contentReference[oaicite:5]{index=5}
      messages,         // OpenAI-compatible messages
      temperature,
      max_tokens: maxTokens,
      stream: false
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || `DeepSeek HTTP ${res.status}`;
    throw new Error(msg);
  }

  const text = (data?.choices?.[0]?.message?.content || "").trim();
  return text;
}

// ---------------------------
// Memory summarization (DeepSeek)
// ---------------------------
function buildSummaryPrompt(lang) {
  const ru =
`Ты обновляешь краткую "память" о диалоге психологического ассистента.
Обнови существующее резюме на основе новых сообщений.
Требования:
- Коротко, до 1200 символов.
- Только устойчивые факты/цели/предпочтения/контекст, полезные в будущем.
- Без лишних чувствительных деталей (обобщай).
- Никаких диагнозов.
Верни только обновлённое резюме.`;

  const en =
`You update a short "memory summary" for a mental-health assistant conversation.
Rules:
- Short (<= 1200 chars).
- Keep stable facts/goals/preferences/context useful later.
- Avoid sensitive detail; generalize.
- No diagnosis.
Return ONLY the updated summary.`;

  return lang === "en" ? en : ru;
}

async function maybeUpdateSummary(convo) {
  const MIN_MESSAGES_BEFORE_SUMMARY = 18;
  const UPDATE_EVERY_N_MESSAGES = 10;

  const lastCount = convo.lastSummarizedCount || 0;
  const total = convo.messages.length;

  if (total < MIN_MESSAGES_BEFORE_SUMMARY) return;
  if ((total - lastCount) < UPDATE_EVERY_N_MESSAGES) return;

  const lang = convo.lang || "ru";

  const newChunk = convo.messages.slice(lastCount).map(m => {
    const role = m.role === "assistant" ? "Assistant" : "User";
    return `${role}: ${m.content}`;
  }).join("\n");

  const prompt = `EXISTING SUMMARY:
${convo.summary || "(empty)"}

NEW MESSAGES:
${newChunk}

Update the summary now. Return ONLY the updated summary.`;

  const summary = await deepseekChat({
    model: DEEPSEEK_SUMMARY_MODEL,
    messages: [
      { role: "system", content: buildSummaryPrompt(lang) },
      { role: "user", content: prompt }
    ],
    temperature: 0.2,
    maxTokens: 300
  });

  if (summary) {
    convo.summary = summary;
    convo.lastSummarizedCount = total;
  }
}

// ---------------------------
// Generate assistant reply (DeepSeek)
// ---------------------------
function buildInstructions(convo) {
  const memory = (convo.summary || "").trim();
  const memoryBlock = memory ? `\n\nMEMORY SUMMARY (may be incomplete):\n${memory}\n` : "";
  return `${SYSTEM_PROMPT}${memoryBlock}`.trim();
}

async function generateReply(convo) {
  const MAX_CONTEXT_MESSAGES = 24;
  const recent = convo.messages.slice(-MAX_CONTEXT_MESSAGES);

  const sys = buildInstructions(convo);

  const messages = [
    { role: "system", content: sys },
    ...recent.map((m) => ({
      role: m.role,
      content: m.content
    }))
  ];

  const text = await deepseekChat({
    model: DEEPSEEK_MODEL,
    messages,
    temperature: 0.8,
    maxTokens: 800
  });

  const lang = convo.lang === "en" ? "en" : "ru";

  return text || (lang === "en"
    ? "I’m here with you. Could you tell me a bit more about what’s going on?"
    : "Я рядом. Расскажешь чуть подробнее, что сейчас происходит?");
}

// ---------------------------
// Express app
// ---------------------------
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.post("/api/new", (req, res) => {
  const store = loadStore();
  const id = newId();

  store[id] = {
    id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lang: "ru",
    summary: "",
    lastSummarizedCount: 0,
    messages: [
      {
        role: "assistant",
        content:
          "Привет! Я Maita — поддерживающий ассистент (RU/EN). Я не врач и не заменяю терапию. Что сейчас важнее всего обсудить?",
        ts: Date.now(),
      },
    ],
  };

  saveStore(store);
  res.json({ conversationId: id });
});

app.get("/api/history", (req, res) => {
  const conversationId = String(req.query.conversationId || "");
  if (!conversationId) return res.status(400).json({ error: "conversationId is required" });

  const store = loadStore();
  const convo = store[conversationId];
  if (!convo) return res.json({ conversationId, messages: [] });

  res.json({ conversationId, messages: convo.messages || [] });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { conversationId: cidRaw, message } = req.body || {};
    const text = String(message || "").trim();
    if (!text) return res.status(400).json({ error: "message is required" });

    const store = loadStore();
    const conversationId = cidRaw ? String(cidRaw) : newId();

    const convo = store[conversationId] || {
      id: conversationId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lang: "ru",
      summary: "",
      lastSummarizedCount: 0,
      messages: [],
    };

    const detected = detectLang(text);
    if (detected !== "unknown") convo.lang = detected;

    convo.messages.push({ role: "user", content: text, ts: Date.now() });

    const riskHigh = isHighRisk(text);

    let reply = "";
    if (riskHigh) {
      reply = crisisTemplate(convo.lang);
    } else {
      try { await maybeUpdateSummary(convo); } catch (_) {}
      reply = await generateReply(convo);
    }

    convo.messages.push({ role: "assistant", content: reply, ts: Date.now() });
    convo.updatedAt = Date.now();

    store[conversationId] = convo;
    saveStore(store);

    res.json({
      conversationId,
      reply,
      meta: {
        risk: riskHigh ? "high" : "low",
        lang: convo.lang,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: err?.message || "Server error",
      name: err?.name
    });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Maita server running on http://localhost:${PORT}`);
});
