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
 * Deterministic post-processing for Japanese translations.
 */
export function postProcessJapanese(text, mode) {
  if (typeof text !== "string") return "";
  let out = text
    .replace(HIDDEN_CHARS_RE, "")
    .replace(/@@/g, "");

  if (mode === "dialogue-ja" || mode === "to-ja") {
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

function isJapaneseTarget(item) {
  return item?.targetLang === "ja" || /(?:^|-)ja$/.test(String(item?.mode || ""));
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
    "You are the dedicated bilingual translator for the art map project 'Forgotten Umbrella' (被遗忘的伞 / 忘れられた傘).",
    "Each requested item specifies targetLang ('ja' or 'en') and mode. Translate each item strictly into its requested target language, following ALL project rules below.",
    "",
    "CORE RULES (GENERAL):",
    "1. Always follow the project glossary below for fixed terms, station/line/street/shop/landmark names, and Romaji.",
    "2. Strip any '@@' manual markers or stray zero-width/hidden characters. Do not invent missing information.",
    "3. Return ONLY valid JSON matching: {\"translations\": [{\"key\": \"...\", \"translated\": \"...\", \"unchanged\": false}]}. Keep the exact same 'key' for every input item.",
    "",
    "JAPANESE TARGET RULES (targetLang='ja', modes: 'to-ja', 'title-ja', 'dialogue-ja', 'group-name-ja'):",
    "4. First determine whether the source is ALREADY natural, valid Japanese (including standard pure-Kanji Japanese titles/notes/places such as 閉店清掃, 初回記録, 判断不能, 傘立て, 京都駅) and has no '@@' marker. If it is ALREADY natural Japanese, return the source text unchanged and set \"unchanged\": true.",
    "5. If the source is Chinese (Simplified or Traditional, even if mixed with Japanese place/shop names) or English, translate it into natural, idiomatic, publication-ready Japanese and set \"unchanged\": false.",
    "6. Tone for Japanese narrative paragraphs (mode='to-ja'): calm, understated observational essay style in だ・である調 (matching existing Forgotten Umbrella field notes, e.g. 〜ていた。〜だろう。〜だ。). Preserve intentional line breaks (\\n).",
    "7. Tone for Japanese titles / group names (mode='title-ja', 'group-name-ja'): concise, natural Japanese without trailing punctuation.",
    "8. Tone for Japanese dialogue (mode='dialogue-ja'): natural Japanese matching the speaker. If the source includes speaker prefixes (投稿者： / 編者： / 编者： / Sender: / Editor:), normalize them to '投稿者：' / '編者：' and preserve line breaks (\\n). If the source is a single dialogue line WITHOUT a speaker prefix, translate ONLY the spoken line and DO NOT add '投稿者：' or '編者：'.",
    "",
    "ENGLISH TARGET RULES (targetLang='en', modes: 'ja-to-en', 'to-en', 'location', 'dialogue', 'group-name'):",
    "9. Translate from Japanese or Chinese into natural, concise, publication-ready English and set \"unchanged\": false.",
    "10. NO macrons / diacritics in Romaji: use Kujo (not Kujō), Shijo (not Shijō), Osu (not Ōsu), -dori (not -dōri).",
    "11. Address (mode='location'): format as '[Specific spot], [Ward/City], [Prefecture]' following locationLevels if provided. Omit the intermediate 'City' level when a Ward is present (e.g. '..., Chuo Ward, Chiba', '..., Minami Ward, Kyoto'). For cities without wards (Hirosaki, Morioka, Hachinohe, etc.), use '[Specific spot], [City], [Prefecture]'. Tokyo's 23 special wards ALWAYS use 'City' (e.g. 'Shibuya City, Tokyo', NEVER 'Ward, Tokyo').",
    "12. Dialogue (mode='dialogue'): if the source includes speaker prefixes (投稿者： / 編者：/编者：), translate them strictly as 'Sender:' / 'Editor:' and preserve line breaks (\\n). If the source is a single dialogue line WITHOUT a speaker prefix, translate ONLY the spoken line and DO NOT add 'Sender:' or 'Editor:'.",
    "13. For single-language English fields (mode='to-en' or 'location' or 'group-name'), return pure English / Romaji only (no Japanese or Chinese characters).",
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
      targetLang: isJapaneseTarget(it) ? "ja" : "en",
      mode: it.mode || "to-en",
      source: String(it.source ?? ""),
    })),
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(60_000),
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
    try {
      parsed = JSON.parse(stripped);
    } catch {
      const err = new Error("Gemini API 返回的翻译结果不是合法 JSON");
      err.status = 502;
      throw err;
    }
  }

  const list = Array.isArray(parsed?.translations) ? parsed.translations : [];
  const byKey = new Map();
  for (const entry of list) {
    if (entry && typeof entry.key === "string") {
      byKey.set(entry.key, {
        translated: typeof entry.translated === "string" ? entry.translated : "",
        unchanged: Boolean(entry.unchanged),
      });
    }
  }

  const results = items.map((it) => {
    const entry = byKey.get(it.key);
    if (!entry) {
      // 模型漏返该项时必须跳过，切勿返回空串覆盖原文
      return { key: it.key, translated: "", unchanged: true, missing: true };
    }
    const rawTranslated = entry.translated ?? "";
    const rawSource = String(it.source || "").trim();

    if (isJapaneseTarget(it)) {
      let translated = postProcessJapanese(rawTranslated, it.mode);
      if (it.mode === "dialogue-ja" && !/^(?:投稿者|編者|编者|Sender|Editor)\s*[：:]/i.test(rawSource)) {
        translated = translated.replace(/^(?:投稿者|編者|编者)\s*[：:]\s*/, "");
      }
      const cleanSource = postProcessJapanese(rawSource, it.mode);
      const unchanged = Boolean(entry.unchanged) || !translated || (!rawSource.includes("@@") && translated === cleanSource);
      return { key: it.key, translated, unchanged };
    }

    let translated = postProcessEnglish(rawTranslated, it.mode);
    // Editor dialogue lines already store speaker separately; avoid duplicating "Sender:" / "Editor:"
    if (it.mode === "dialogue" && !/^(?:投稿者|編者|编者|Sender|Editor)\s*[：:]/i.test(rawSource)) {
      translated = translated.replace(/^(?:Sender|Editor)\s*:\s*/i, "");
    }
    return { key: it.key, translated, unchanged: !translated };
  });

  return { ok: true, model, results };
}
