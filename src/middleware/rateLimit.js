const rateLimit = require('express-rate-limit');

const publicSubmissionLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 15, // max 15 submissions per minute per IP + widgetId
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const widgetId = req.body?.widgetId || 'no-widget';
    return `${ip}:${widgetId}`;
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many submissions. Please slow down and try again shortly.',
    });
  },
});

module.exports = { publicSubmissionLimiter };