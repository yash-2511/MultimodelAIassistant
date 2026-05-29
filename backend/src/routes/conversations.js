import express from 'express';
import PDFDocument from 'pdfkit';
import { deleteConversation, getConversation, getMedia, getMessages, listConversations } from '../models/database.js';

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
        try { return JSON.parse(message.media_ids || '[]'); } catch (error) { return []; }
      })()
    }));

    res.json({ conversation, messages });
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

    const formatMediaList = async (mediaIdsRaw) => {
      const mediaIds = (() => {
        try { return JSON.parse(mediaIdsRaw || '[]'); } catch (error) { return []; }
      })();
      if (!Array.isArray(mediaIds) || !mediaIds.length) return '';
      const names = await Promise.all(mediaIds.map(async (id) => (await getMedia(id))?.original_name || id));
      return `Media: ${names.join(', ')}`;
    };

    const mediaLines = await Promise.all(messages.map((m) => formatMediaList(m.media_ids)));

    const markdown = [
      `# ${conversation.title || 'Conversation'}`,
      '',
      ...messages.map((message, i) =>
        [`## ${message.role === 'user' ? 'User' : 'Assistant'}`,
          message.content || '',
          mediaLines[i]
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
      for (let i = 0; i < messages.length; i++) {
        const message = messages[i];
        doc.fontSize(12).fillColor('#0f172a').text(message.role === 'user' ? 'User' : 'Assistant', { underline: true });
        doc.moveDown(0.3);
        doc.fontSize(11).fillColor('#111827').text(message.content || '');
        if (mediaLines[i]) {
          doc.moveDown(0.2);
          doc.fontSize(10).fillColor('#4b5563').text(mediaLines[i]);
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