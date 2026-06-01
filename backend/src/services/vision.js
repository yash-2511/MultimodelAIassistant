/**
 * vision.js
 *
 * Gemini API wrapper.
 * Changes from original:
 *   - chatTextWithContext() — new export that injects RAG context
 *     into the system instruction before calling Gemini.
 *   - All multimodal functions (analyzeImage, analyzeVideoFrames,
 *     analyzeDocument, analyzeMultipleImages) accept an optional ragContext
 *     parameter and prepend it to the user turn when provided.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { geminiApiKey } from '../config.js';

const genAI = new GoogleGenerativeAI(geminiApiKey);
const MODEL_NAME = 'gemini-2.0-flash';

// ── System instruction ────────────────────────────────────────────────────────

const BASE_SYSTEM_INSTRUCTION = `You are a helpful, accurate AI assistant. Follow these rules strictly:

ACCURACY & MEMORY:
- Your ONLY source of conversation history is the messages provided to you in this request. Do NOT invent, guess, or blend information from different conversation turns.
- When asked to recall or summarise previous questions and answers, reproduce only what is explicitly present in the history provided — nothing else.
- If a question or answer is not in the provided history, say so clearly rather than guessing.

RESPONSE LENGTH & STRUCTURE:
- Aim for balanced responses: thorough enough to fully answer the question, concise enough to avoid unnecessary padding.
- For simple factual questions: 2–4 sentences is fine.
- For explanations, analyses, or multi-part questions: use clear structure (short intro, organised body, brief conclusion if needed).
- Never truncate an answer that genuinely needs detail, and never pad a short answer with filler.

FORMATTING:
- Use markdown when it improves clarity: code blocks for code, bullet lists for enumerable items, bold for key terms.
- Do NOT use headers (##) for short conversational answers.
- Never repeat the user's question back to them.
- Never add unnecessary preamble like "Great question!" or "Certainly!".`;

/**
 * Build system instruction with optional RAG context block.
 * The context is injected as a clearly-labelled section so Gemini
 * knows to ground answers in it when relevant.
 */
function buildSystemInstruction(ragContext) {
  if (!ragContext || !ragContext.trim()) return BASE_SYSTEM_INSTRUCTION;

  return `${BASE_SYSTEM_INSTRUCTION}

RETRIEVED CONTEXT (use this to answer questions about uploaded files):
The following passages were retrieved from the user's uploaded files. 
Use them to answer the query when relevant. Always prefer this context 
over your general knowledge when the topic is covered here.
Cite the source name when referencing retrieved content.

${ragContext}`;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function toText(value) {
  return String(value || '').trim();
}

function roleToGeminiRole(role) {
  return role === 'assistant' ? 'model' : 'user';
}

function buildContents(history = [], userTurn) {
  const contents = [];

  const normalised = history
    .filter((m) => m.content && String(m.content).trim())
    .map((m) => ({
      role: roleToGeminiRole(m.role),
      parts: [{ text: toText(m.content) }],
    }));

  for (const turn of normalised) {
    const last = contents[contents.length - 1];
    if (last && last.role === turn.role) {
      last.parts[0].text += `\n${turn.parts[0].text}`;
    } else {
      contents.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
    }
  }

  contents.push({ role: 'user', parts: [{ text: toText(userTurn) }] });
  return contents;
}

function normalizeStream(result) {
  if (result?.stream) return result.stream;
  if (typeof result?.[Symbol.asyncIterator] === 'function') return result;
  throw new Error('Gemini stream was not returned');
}

async function tryGenerateWithModel(modelName, contents, systemInstruction) {
  const model = genAI.getGenerativeModel({
    model: modelName,
    ...(systemInstruction ? { systemInstruction } : {}),
  });
  return model.generateContentStream({ contents });
}

async function getStream(contents, systemInstruction) {
  const candidates = [MODEL_NAME, 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash'];
  let lastErr = null;
  for (const candidate of candidates) {
    try {
      const response = await tryGenerateWithModel(candidate, contents, systemInstruction);
      return normalizeStream(response);
    } catch (err) {
      lastErr = err;
      continue;
    }
  }
  const message = lastErr?.message ?? 'All Gemini model candidates failed';
  throw new Error(`[Gemini] generateContent failed: ${message}`);
}

function createSingleImageParts(base64String, mimeType, promptText) {
  return [
    { inlineData: { data: base64String, mimeType } },
    { text: promptText },
  ];
}

// ── Exports ───────────────────────────────────────────────────────────────────

export async function analyzeImage(base64String, mimeType, userPrompt, conversationHistory = [], ragContext = '') {
  const contents = buildContents(
    conversationHistory,
    toText(userPrompt) || 'Describe this image in detail.'
  );
  const last = contents[contents.length - 1];
  last.parts = createSingleImageParts(base64String, mimeType, last.parts[0].text);
  return getStream(contents, buildSystemInstruction(ragContext));
}

export async function analyzeMultipleImages(imagesArray = [], userPrompt = '', ragContext = '') {
  if (imagesArray.length > 4) {
    throw new Error('Up to 4 images are supported for comparison');
  }
  const parts = imagesArray.flatMap((image) => [
    { inlineData: { data: image.base64, mimeType: image.mimeType } },
  ]);
  parts.push({ text: toText(userPrompt) || 'Compare and describe these images.' });
  const contents = [{ role: 'user', parts }];
  return getStream(contents, buildSystemInstruction(ragContext));
}

export async function analyzeVideoFrames(framesArray = [], videoMetadata = {}, userPrompt = '', conversationHistory = [], ragContext = '') {
  const metadataText = `Video metadata: ${JSON.stringify(videoMetadata || {})}`;
  const parts = [];
  parts.push({ text: metadataText });

  for (const frame of framesArray) {
    parts.push({ text: `Frame at ${frame.timestampSeconds}s:` });
    parts.push({ inlineData: { data: frame.base64, mimeType: frame.mimeType } });
  }
  parts.push({ text: toText(userPrompt) || 'Describe what is happening in this video.' });

  const historyText = conversationHistory
    .slice(-6)
    .filter((m) => m.content)
    .map((m) => `${m.role}: ${toText(m.content)}`)
    .join('\n');

  if (historyText) {
    parts.unshift({ text: `Prior conversation:\n${historyText}\n\n` });
  }

  const contents = [{ role: 'user', parts }];
  return getStream(contents, buildSystemInstruction(ragContext));
}

export async function analyzeDocument(base64String, mimeType, userPrompt, ragContext = '') {
  const systemInstruction = `${buildSystemInstruction(ragContext)}

You are also a document analysis assistant. Extract structured information accurately.
Return tables as JSON arrays. Give a thorough but well-organised answer.`;
  const contents = [{
    role: 'user',
    parts: createSingleImageParts(base64String, mimeType, toText(userPrompt) || 'Analyse this document.'),
  }];
  return getStream(contents, systemInstruction);
}

/**
 * Plain text chat — original export kept for backward compatibility.
 */
export async function chatText(userPrompt, conversationHistory = []) {
  const contents = buildContents(conversationHistory, userPrompt);
  return getStream(contents, BASE_SYSTEM_INSTRUCTION);
}

/**
 * RAG-enhanced text chat — injects retrieved context into system instruction.
 * This is what chat.js uses for all text-only turns.
 */
export async function chatTextWithContext(userPrompt, conversationHistory = [], ragContext = '') {
  const contents = buildContents(conversationHistory, userPrompt);
  return getStream(contents, buildSystemInstruction(ragContext));
}

/**
 * Generate a short, meaningful conversation title from the user's first message.
 * Returns a concise noun-phrase summary (3–7 words, no punctuation, no quotes).
 */
export async function generateConversationTitle(userMessage) {
  const model = genAI.getGenerativeModel({ model: MODEL_NAME });
  const prompt = `Generate a short conversation title (3-7 words, no punctuation, no quotes) that captures the topic of this user message: "${userMessage.slice(0, 300)}"

Reply with only the title, nothing else.`;
  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim().replace(/^["']|["']$/g, '');
    return text.slice(0, 80) || userMessage.trim().slice(0, 60);
  } catch {
    // Fallback to truncated message if LLM call fails
    return userMessage.trim().slice(0, 60) + (userMessage.trim().length > 60 ? '…' : '');
  }
}