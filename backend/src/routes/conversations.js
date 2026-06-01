import express from 'express';
import PDFDocument from 'pdfkit';
import { deleteConversation, getConversation, getMessages, getMediaByIds, listConversations, updateConversationTitle } from '../models/database.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json({ conversations: await listConversations() });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const conversation = await getConversation(req.params.id);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    const rawMessages = await getMessages(req.params.id);
    const messages = rawMessages.map((message) => ({
      ...message,
      mediaRefs: (() => {
        try { return JSON.parse(message.media_ids || '[]'); } catch { return []; }
      })()
    }));

    // Collect all unique media IDs across all messages
    const allMediaIds = Array.from(
      new Set(messages.flatMap((m) => {
        try { return JSON.parse(m.media_ids || '[]'); } catch { return []; }
      }))
    );

    // Fetch all media records in a single query instead of N separate calls
    const mediaRecords = allMediaIds.length > 0
      ? await getMediaByIds(allMediaIds)
      : [];

    res.json({ conversation, messages, media: mediaRecords });
  } catch (e) { next(e); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const { title } = req.body || {};
    if (!title || typeof title !== 'string') {
      return res.status(400).json({ error: 'title is required' });
    }
    const conversation = await getConversation(req.params.id);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    await updateConversationTitle(req.params.id, title.trim().slice(0, 100));
    res.json({ updated: true });
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await deleteConversation(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Conversation not found' });
    res.json({ deleted: true });
  } catch (e) { next(e); }
});

router.post('/export/:convId', async (req, res, next) => {
  try {
    const conversation = await getConversation(req.params.convId);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    const messages = await getMessages(req.params.convId);
    const format = String(req.query.format || 'markdown').toLowerCase();

    const allMediaIds = Array.from(
      new Set(messages.flatMap((m) => {
        try { return JSON.parse(m.media_ids || '[]'); } catch { return []; }
      }))
    );
    const mediaMap = new Map(
      (allMediaIds.length > 0 ? await getMediaByIds(allMediaIds) : []).map((m) => [m.id, m])
    );

    const formatMediaList = (mediaIdsRaw) => {
      const ids = (() => { try { return JSON.parse(mediaIdsRaw || '[]'); } catch { return []; } })();
      if (!ids.length) return '';
      return `Media: ${ids.map((id) => mediaMap.get(id)?.original_name || id).join(', ')}`;
    };

    const markdown = [
      `# ${conversation.title || 'Conversation'}`,
      '',
      ...messages.map((message) =>
        [`## ${message.role === 'user' ? 'User' : 'Assistant'}`,
          message.content || '',
          formatMediaList(message.media_ids)
        ].filter(Boolean).join('\n')
      )
    ].join('\n\n');

    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.convId}.pdf"`);
      const doc = new PDFDocument({ margin: 40 });
      doc.pipe(res);
      doc.fontSize(18).text(conversation.title || 'Conversation');
      doc.moveDown();
      for (const message of messages) {
        doc.fontSize(12).fillColor('#0f172a').text(message.role === 'user' ? 'User' : 'Assistant', { underline: true });
        doc.moveDown(0.3);
        doc.fontSize(11).fillColor('#111827').text(message.content || '');
        const mediaLine = formatMediaList(message.media_ids);
        if (mediaLine) {
          doc.moveDown(0.2);
          doc.fontSize(10).fillColor('#4b5563').text(mediaLine);
        }
        doc.moveDown();
      }
      doc.end();
      return;
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.send(markdown);
  } catch (e) { next(e); }
});

export default router;