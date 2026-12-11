import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const MACRON_MAP = {
  "\u0101": "a", "\u012b": "i", "\u016b": "u", "\u0113": "e", "\u014d": "o",
  "\u0100": "A", "\u012a": "I", "\u016a": "U", "\u0112": "E", "\u014c": "O",
};

const HIDDEN_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/**
 * Read .env file from repo root (if present) and return key-value map.
 */
async function readDotEnv(rootDir) {
  const envPath = path.join(rootDir, ".env");
  try {
    const raw = await fs.readFile(envPath, "utf8");
    const out = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Deterministic post-processing to enforce project Romaji & formatting rules.
 */
export function postProcessEnglish(text, mode) {
  if (typeof text !== "string") return "";
  let out = text
    .replace(HIDDEN_CHARS_RE, "")
    .replace(/@@/g, "")
    .replace(/[\u0101\u012b\u016b\u0113\u014d\u0100\u012a\u016a\u0112\u014c]/g, (ch) => MACRON_MAP[ch] || ch);

  // Tokyo special wards use "City" instead of "Ward"
  out = out.replace(/\bWard,\s*Tokyo\b/g, "City, Tokyo");

  if (mode === "dialogue" || mode === "ja-to-en") {
    // Preserve intentional line breaks, clean trailing spaces per line
    out = out
      .split(/\r?\n/)
      .map((line) => line.replace(/[ \t]+$/g, ""))
      .join("\n")
      .trim();
  } else {
    out = out.replace(/\s+/g, " ").trim();
  }
  return out;
}

/**
 * Build system instruction combining docs/翻译流程.md rules + docs/翻译对照表.md.
 */
async function buildSystemInstruction(rootDir) {
  let glossary = "";
  try {
    glossary = await fs.readFile(path.join(rootDir, "docs", "翻译对照表.md"), "utf8");
  } catch {
    glossary = "";
  }

  return [
    "You are the dedicated translator for the art map project 'Forgotten Umbrella' (被遗忘的伞 / 忘れられた傘).",
    "Translate each requested item into natural, concise, publication-ready English following ALL project rules strictly.",
    "",
    "CORE RULES:",
    "1. Always follow the project glossary below for fixed terms, station/line/street/shop/landmark names, and Romaji.",
    "2. NO macrons / diacritics in Romaji: use Kujo (not Kujō), Shijo (not Shijō), Osu (not Ōsu), -dori (not -dōri).",
    "3. Address (mode='location'): format as '[Specific spot], [Ward/City], [Prefecture]' following locationLevels if provided. Omit the intermediate 'City' level when a Ward is present (e.g. '..., Chuo Ward, Chiba', '..., Minami Ward, Kyoto'). For cities without wards (Hirosaki, Morioka, Hachinohe, etc.), use '[Specific spot], [City], [Prefecture]'. Tokyo's 23 special wards ALWAYS use 'City' (e.g. 'Shibuya City, Tokyo', NEVER 'Ward, Tokyo').",
    "4. Dialogue (mode='dialogue'): if the source includes speaker prefixes (投稿者： / 編者：/编者：), translate them strictly as 'Sender:' / 'Editor:' and preserve line breaks (\\n). If the source is a single dialogue line WITHOUT a speaker prefix, translate ONLY the spoken line and DO NOT add 'Sender:' or 'Editor:'.",
    "5. Strip any '@@' manual markers or stray full-width spaces. Do not invent missing information.",
    "6. For single-language fields (mode='to-en' or 'location' or 'group-name'), return pure English / Romaji only (no Japanese or Chinese characters).",
    "7. Return ONLY valid JSON matching: {\"translations\": [{\"key\": \"...\", \"translated\": \"...\"}]}. Keep the exact same 'key' for every input item.",
    "",
    glossary ? `PROJECT GLOSSARY (docs/翻译对照表.md):\n${glossary}` : "",
  ].join("\n");
}

/**
 * Translate a batch of items using Gemini API.
 */
export async function translateWithGemini({ rootDir, items, context = {} }) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, model: DEFAULT_MODEL, results: [] };
  }

  const dotEnv = await readDotEnv(rootDir);
  const apiKey = (process.env.GEMINI_API_KEY || dotEnv.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || dotEnv.GEMINI_MODEL || DEFAULT_MODEL).trim();

  if (!apiKey) {
    const err = new Error("未配置 GEMINI_API_KEY：请在项目根目录的 .env 文件中填写 GEMINI_API_KEY=你的密钥");
    err.status = 400;
    throw err;
  }

  const systemInstruction = await buildSystemInstruction(rootDir);

  const userPayload = {
    context,
    items: items.map((it) => ({
      key: it.key,
      label: it.label || it.key,
      mode: it.mode || "to-en",
      source: String(it.source ?? ""),
    })),
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Translate the following items according to the project rules and glossary:\n" + JSON.stringify(userPayload, null, 2),
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || JSON.stringify(errJson);
    } catch {
      detail = await res.text().catch(() => "");
    }
    const err = new Error(`Gemini API 请求失败 (${res.status}): ${detail || res.statusText}`);
    err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
    throw err;
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    const err = new Error("Gemini API 未返回有效翻译内容");
    err.status = 502;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Fallback if model wrapped JSON in markdown fences
    const stripped = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    parsed = JSON.parse(stripped);
  }

  const list = Array.isArray(parsed?.translations) ? parsed.translations : [];
  const byKey = new Map();
  for (const entry of list) {
    if (entry && typeof entry.key === "string") {
      byKey.set(entry.key, typeof entry.translated === "string" ? entry.translated : "");
    }
  }

  const results = items.map((it) => {
    let translated = postProcessEnglish(byKey.get(it.key) ?? "", it.mode);
    // Editor dialogue lines already store speaker separately; avoid duplicating "Sender:" / "Editor:"
    if (it.mode === "dialogue" && !/^(?:投稿者|編者|编者)[：:]/.test(String(it.source || "").trim())) {
      translated = translated.replace(/^(?:Sender|Editor)\s*:\s*/i, "");
    }
    return { key: it.key, translated };
  });

  return { ok: true, model, results };
}
