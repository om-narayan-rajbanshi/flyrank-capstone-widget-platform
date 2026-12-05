const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const widgetRepo = require('../repositories/widgetRepo');
const submissionRepo = require('../repositories/submissionRepo');
const { publicSubmissionLimiter } = require('../middleware/rateLimit');
const { resolveGeo } = require('../services/geoService');
const { dispatchSubmissionSideEffect } = require('../services/sideEffectService');

const router = express.Router();

const submissionSchema = z.object({
  widgetId: z.string().uuid(),
  data: z.record(z.string().max(1000)).refine((obj) => Object.keys(obj).length > 0, {
    message: 'Submission data must contain at least one field',
  }),
  _hp_website: z.string().optional().default(''),
});

// Public cached widget configuration
router.get('/widgets/:id/config', async (req, res, next) => {
  try {
    const uuidCheck = z.string().uuid().safeParse(req.params.id);
    if (!uuidCheck.success) return res.status(400).json({ error: 'Invalid widget ID' });

    const widget = await widgetRepo.getPublicWidgetById(req.params.id);
    if (!widget) return res.status(404).json({ error: 'Widget not found' });

    res.set('Cache-Control', 'public, max-age=60');
    res.json({
      id: widget.id,
      type: widget.type,
      version: widget.version,
      config: widget.config_json,
    });
  } catch (err) {
    next(err);
  }
});

// Public hardened submission endpoint
router.post('/submissions', publicSubmissionLimiter, async (req, res, next) => {
  try {
    const parsed = submissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid submission payload', details: parsed.error.flatten() });
    }

    const { widgetId, data, _hp_website } = parsed.data;

    // 1. Honeypot bot check (Probe 6)
    if (_hp_website && _hp_website.trim().length > 0) {
      return res.status(422).json({ error: 'Submission rejected by spam filter' });
    }

    // 2. Verify active widget & tenant linkage
    const widget = await widgetRepo.getPublicWidgetById(widgetId);
    if (!widget) return res.status(404).json({ error: 'Widget not found or inactive' });

    // Validate required fields defined in widget config
    const configuredFields = widget.config_json.fields || [];
    for (const field of configuredFields) {
      const val = data[field.name];
      if (field.required && (!val || !val.trim())) {
        return res.status(400).json({ error: `Missing required field: ${field.name}` });
      }
      if (field.type === 'email' && val && !z.string().email().safeParse(val).success) {
        return res.status(400).json({ error: `Invalid email address in field: ${field.name}` });
      }
    }

    // 3. IP hashing + Geo-enrichment fallback chain (Probe 4)
    const rawIp = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    const ipHash = crypto.createHash('sha256').update(rawIp).digest('hex');
    const geo = await resolveGeo(rawIp);

    // 4. Persist submission
    const saved = await submissionRepo.insertSubmission({
      widgetId: widget.id,
      tenantId: widget.tenant_id,
      payload: data,
      ipHash,
      geoCountry: geo.country,
      geoCity: geo.city,
      geoProvider: geo.provider,
    });

    // 5. Non-blocking side effect (Probe 5)
    await dispatchSubmissionSideEffect({
      submissionId: saved.id,
      widgetId: widget.id,
      data,
    });

    res.status(201).json({
      status: 'accepted',
      submissionId: saved.id,
      geoProvider: geo.provider,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;