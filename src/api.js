import { MODELS } from "./config.js";

const API_URL = "https://gen.pollinations.ai/v1/chat/completions";

function estimateCost(model, usage) {
  const pricing = MODELS[model] || MODELS["openai/gpt-6-luna"];
  const p = Number(usage?.prompt_tokens || 0);
  const c = Number(usage?.completion_tokens || 0);
  return (p / 1_000_000) * pricing.inputPerMillion + (c / 1_000_000) * pricing.outputPerMillion;
}

function extractJsonObject(raw) {
  if (typeof raw !== "string") {
    throw new Error("The workbench assistant returned an empty response. Please try again.");
  }
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Could not parse JSON response. Please try again.");
  }
}

function requireText(val, field, maxLen = 420) {
  if (typeof val !== "string" || val.trim().length < 2) {
    throw new Error(`Incomplete response (missing ${field}). Please try again.`);
  }
  return val.trim().slice(0, maxLen);
}

async function callJson({ apiKey, model, systemPrompt, userPrompt, maxTokens = 1800, onUsage }) {
  if (!apiKey) {
    const err = new Error("Connect your Pollinations account first.");
    err.code = "NOT_CONNECTED";
    throw err;
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      max_completion_tokens: maxTokens,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    let message = `Benchmat API error (${response.status})`;
    if (response.status === 401 || response.status === 403) {
      message = "Session expired or lacks text access. Reconnect Pollinations.";
    } else if (response.status === 402) {
      message = "Quest credit or key budget exhausted. Adjust budget or reconnect.";
    } else {
      try {
        const body = await response.json();
        const detail = body?.error?.message || body?.message;
        if (typeof detail === "string" && detail.trim()) message = detail.trim();
      } catch {
        // Keep status message.
      }
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  const payload = await response.json();
  const cost = estimateCost(model, payload?.usage);
  if (typeof onUsage === "function") onUsage({ calls: 1, cost });
  const content = payload?.choices?.[0]?.message?.content;
  const rawText = Array.isArray(content)
    ? content.map((part) => part?.text || "").join("")
    : content;
  return extractJsonObject(rawText);
}

export async function explainFailureMode({ apiKey, model, objectName, part, removedParts, onUsage }) {
  const removedList = removedParts.length > 0 ? removedParts.join(", ") : part.name;
  const parsed = await callJson({
    apiKey,
    model,
    systemPrompt: `You are a practical repair engineer explaining real physical mechanisms accurately. Never invent fictional parts. Return STRICT JSON only.`,
    userPrompt: `Object: ${objectName}
Inspected/removed part: ${part.name} (${part.material}) — ${part.role}
All currently removed parts: ${removedList}

Explain honestly what breaks or behaves differently if the user tries to run this ${objectName} without ${removedList}.
Return JSON:
{
  "symptom": "1 short crisp sentence describing the observable symptom",
  "why": "2 crisp factual sentences explaining the physical reason",
  "safetyNote": "1 short real-world repair/safety note (or 'Low voltage / safe to inspect.')"
}`,
    maxTokens: 1200,
    onUsage,
  });

  return {
    symptom: requireText(parsed?.symptom, "symptom", 200),
    why: requireText(parsed?.why, "explanation", 400),
    safetyNote: requireText(parsed?.safetyNote, "safety note", 200),
  };
}

export async function askPartQuestion({ apiKey, model, objectName, part, question, onUsage }) {
  const parsed = await callJson({
    apiKey,
    model,
    systemPrompt: `You are a clear, grounded hardware engineer answering a curious user about a real ${objectName}. Be concise and factually accurate. Return STRICT JSON only.`,
    userPrompt: `Selected part: ${part.name} (${part.material}) — ${part.role}
User question: "${question}"
Return JSON:
{
  "answer": "2-3 crisp factual sentences directly answering the question"
}`,
    maxTokens: 1200,
    onUsage,
  });

  return requireText(parsed?.answer, "answer", 500);
}

export async function generateQuizQuestion({ apiKey, model, objectName, parts, onUsage }) {
  const list = parts.map((p) => `- ${p.name}: ${p.role}`).join("\n");
  const parsed = await callJson({
    apiKey,
    model,
    systemPrompt: `Create ONE practical, factually true multiple-choice troubleshooting question about this ${objectName}. Return STRICT JSON only.`,
    userPrompt: `Real parts:\n${list}\n\nReturn JSON:
{
  "question": "1 clear scenario question",
  "options": ["option A", "option B", "option C"],
  "correctIndex": 0,
  "explanation": "1-2 factual sentences explaining why"
}`,
    maxTokens: 1400,
    onUsage,
  });

  const options = Array.isArray(parsed?.options)
    ? parsed.options.filter((x) => typeof x === "string" && x.trim().length > 1).slice(0, 3)
    : [];
  const correctIndex = Number(parsed?.correctIndex);
  if (options.length < 3 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 2) {
    throw new Error("Incomplete quiz question returned. Please try again.");
  }

  return {
    question: requireText(parsed?.question, "quiz question", 240),
    options: options.map((o) => o.trim().slice(0, 140)),
    correctIndex,
    explanation: requireText(parsed?.explanation, "quiz explanation", 260),
  };
}

export async function generateCustomTeardown({ apiKey, model, objectName, onUsage }) {
  const parsed = await callJson({
    apiKey,
    model,
    systemPrompt: `You produce factual, real-world component teardowns of everyday physical objects.
List ONLY real parts that genuinely exist inside the object — never invent decorative parts.
Return STRICT JSON only.`,
    userPrompt: `Take apart: "${objectName}"
Return 6 real internal parts ordered from outer layer (1) to inner core (6):
{
  "name": "Clean object name",
  "subtitle": "short mechanism summary (e.g. 'Pneumatic piston · 6 real parts')",
  "parts": [
    {
      "id": "part-1",
      "name": "Real part name",
      "material": "Typical real material",
      "layer": 1,
      "role": "1-2 factual sentences on what it actually does"
    }
  ]
}`,
    maxTokens: 2200,
    onUsage,
  });

  if (!Array.isArray(parsed?.parts) || parsed.parts.length < 4) {
    throw new Error("Could not generate a complete real-parts teardown. Please try again.");
  }

  const parts = parsed.parts.slice(0, 7).map((p, idx) => ({
    id: `custom-${idx + 1}`,
    name: requireText(p?.name, `part ${idx + 1} name`, 64),
    material: requireText(p?.material, `part ${idx + 1} material`, 70),
    layer: Math.max(1, Math.min(6, Math.round(Number(p?.layer) || idx + 1))),
    role: requireText(p?.role, `part ${idx + 1} role`, 280),
  }));

  return {
    id: `custom-${Date.now()}`,
    name: requireText(parsed?.name, "object name", 64),
    subtitle: requireText(parsed?.subtitle, "mechanism summary", 80),
    isCustom: true,
    parts,
  };
}
