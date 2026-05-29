import { GoogleGenerativeAI } from '@google/generative-ai';
import { geminiApiKey } from '../config.js';

const genAI = new GoogleGenerativeAI(geminiApiKey);
const MODEL_NAME = 'gemini-2.0-flash';

// ── System instruction ────────────────────────────────────────────────────────
// Fixes:
//  1. Hallucination / memory mixing — strict instruction to only use conversation
//     history provided, never invent or blend answers from different turns.
//  2. Response length — balanced, well-structured replies.
//  3. Format — markdown headings/bullets only when they genuinely add clarity.
const SYSTEM_INSTRUCTION = `You are a helpful, accurate AI assistant. Follow these rules strictly:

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

function toText(value) {
  return String(value || '').trim();
}

function roleToGeminiRole(role) {
  return role === 'assistant' ? 'model' : 'user';
}

// Build proper multi-turn history for Gemini
// Returns an array of { role, parts } objects
function buildContents(history = [], userTurn) {
  const contents = [];

  // Normalise history into alternating user/model turns
  // Gemini requires strict alternation and that the last turn is 'user'
  const normalised = history
    .filter((m) => m.content && String(m.content).trim())
    .map((m) => ({
      role: roleToGeminiRole(m.role),
      parts: [{ text: toText(m.content) }],
    }));

  // Merge consecutive same-role turns (Gemini rejects them)
  for (const turn of normalised) {
    const last = contents[contents.length - 1];
    if (last && last.role === turn.role) {
      last.parts[0].text += `\n${turn.parts[0].text}`;
    } else {
      contents.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
    }
  }

  // Append the new user message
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

export async function analyzeImage(base64String, mimeType, userPrompt, conversationHistory = []) {
  const contents = buildContents(
    conversationHistory,
    toText(userPrompt) || 'Describe this image in detail.'
  );
  // Replace last user turn parts to include the image
  const last = contents[contents.length - 1];
  last.parts = createSingleImageParts(base64String, mimeType, last.parts[0].text);
  return getStream(contents, SYSTEM_INSTRUCTION);
}

export async function analyzeMultipleImages(imagesArray = [], userPrompt = '') {
  if (imagesArray.length > 4) {
    throw new Error('Up to 4 images are supported for comparison');
  }
  const parts = imagesArray.flatMap((image) => [
    { inlineData: { data: image.base64, mimeType: image.mimeType } },
  ]);
  parts.push({ text: toText(userPrompt) || 'Compare and describe these images.' });
  const contents = [{ role: 'user', parts }];
  return getStream(contents, SYSTEM_INSTRUCTION);
}

export async function analyzeVideoFrames(framesArray = [], videoMetadata = {}, userPrompt = '', conversationHistory = []) {
  const metadataText = `Video metadata: ${JSON.stringify(videoMetadata || {})}`;
  const parts = [];
  parts.push({ text: metadataText });

  for (const frame of framesArray) {
    parts.push({ text: `Frame at ${frame.timestampSeconds}s:` });
    parts.push({ inlineData: { data: frame.base64, mimeType: frame.mimeType } });
  }
  parts.push({ text: toText(userPrompt) || 'Describe what is happening in this video.' });

  // Prepend history as a preamble text block in the first user part
  const historyText = conversationHistory
    .slice(-6)
    .filter((m) => m.content)
    .map((m) => `${m.role}: ${toText(m.content)}`)
    .join('\n');

  if (historyText) {
    parts.unshift({ text: `Prior conversation:\n${historyText}\n\n` });
  }

  const contents = [{ role: 'user', parts }];
  return getStream(contents, SYSTEM_INSTRUCTION);
}

export async function analyzeDocument(base64String, mimeType, userPrompt) {
  const systemInstruction = `You are a document analysis assistant. Extract structured information accurately.
Return tables as JSON arrays. Give a thorough but well-organised answer.`;
  const contents = [{
    role: 'user',
    parts: createSingleImageParts(base64String, mimeType, toText(userPrompt) || 'Analyse this document.'),
  }];
  return getStream(contents, systemInstruction);
}

export async function chatText(userPrompt, conversationHistory = []) {
  const contents = buildContents(conversationHistory, userPrompt);
  return getStream(contents, SYSTEM_INSTRUCTION);
}