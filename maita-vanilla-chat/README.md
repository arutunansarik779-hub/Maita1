# Maita (vanilla HTML/CSS/JS) + Node proxy (OpenAI)

This project gives you:
- A **beautiful chat UI** (pure HTML/CSS/JS)
- A **Node.js backend** that calls OpenAI safely (API key stays on server)
- **Conversation memory** (stored on server in `data/conversations.json` + a running summary)
- **Bilingual RU/EN** auto language (assistant replies in the user's language)
- **Safety routing** using the Moderation API (self-harm intent/instructions -> crisis response)

## Quick start

1) Install Node.js 18+ (recommended 20+)
2) Install dependencies:

```bash
npm install
```

3) Create `.env` from example:

```bash
cp .env.example .env
```

4) Put your key in `.env`:
`OPENAI_API_KEY=...`

5) Run:

```bash
npm run dev
```

Open: http://localhost:3000

## Important security note

Never put `OPENAI_API_KEY` into browser JavaScript.
The frontend calls your backend endpoint `/api/chat`.
