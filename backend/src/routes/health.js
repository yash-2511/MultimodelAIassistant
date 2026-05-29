import express from 'express';
const router = express.Router();

router.get('/', (req, res) => {
  const uptime = process.uptime();
  const mem = process.memoryUsage();
  res.json({ status: 'ok', uptime, memoryUsage: mem });
});

export default router;
