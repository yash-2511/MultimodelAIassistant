export function estimateTokens(text) {
  return Math.ceil((text || '').length / 4);
}

export function summarizeConversation(messages) {
  const recent = messages.slice(-3);
  const older = messages.slice(0, Math.max(0, messages.length - 3));
  const summary = older.map((message) => `${message.role}: ${String(message.content || '').slice(0, 120)}`).join(' | ');
  return {
    messages: summary ? [{ role: 'system', content: `Conversation summary: ${summary}`, mediaRefs: [] }, ...recent] : recent
  };
}

export function trimConversation(messages, maxTokens = 50000) {
  const totalTokens = messages.reduce((total, message) => total + estimateTokens(message.content || ''), 0);
  if (totalTokens <= maxTokens) return messages;
  return summarizeConversation(messages).messages;
}
