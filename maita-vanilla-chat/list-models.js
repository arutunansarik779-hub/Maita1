import dotenv from "dotenv";
dotenv.config();

const url = "https://generativelanguage.googleapis.com/v1beta/models?key=" + process.env.GEMINI_API_KEY;

const res = await fetch(url);
const data = await res.json();

if (!res.ok) {
  console.error("HTTP", res.status, data);
  process.exit(1);
}

const models = (data.models || []).map(m => ({
  name: m.name,
  methods: m.supportedGenerationMethods
}));

console.table(models.slice(0, 50));
console.log("Total:", models.length);
