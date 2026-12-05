const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const widgetRepo = require('../repositories/widgetRepo');
const submissionRepo = require('../repositories/submissionRepo');

const router = express.Router();

const widgetSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.enum(['signup', 'contact', 'cta']),
  config: z.object({
    title: z.string().min(1).max(150),
    description: z.string().max(300).optional().default(''),
    fields: z.array(
      z.object({
        name: z.string().min(1).max(40),
        label: z.string().min(1).max(60),
        type: z.enum(['text', 'email', 'textarea']),
        required: z.boolean().default(true),
      })
    ).min(1).max(10),
    buttonText: z.string().min(1).max(40).default('Submit'),
  }),
});

function attachSnippet(widget) {
  const baseUrl = process.env.PUBLIC_API_BASE_URL || 'http://localhost:3000';
  return {
    ...widget,
    embedSnippet: `<script src="${baseUrl}/widget.v1.js" data-widget-id="${widget.id}" async></script>`,
  };
}

router.post('/widgets', requireAuth, async (req, res, next) => {
  try {
    const parsed = widgetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });

    const widget = await widgetRepo.createWidget(req.tenantId, parsed.data);
    res.status(201).json(attachSnippet(widget));
  } catch (err) {
    next(err);
  }
});

router.get('/widgets', requireAuth, async (req, res, next) => {
  try {
    const widgets = await widgetRepo.listWidgetsByTenant(req.tenantId);
    res.json(widgets.map(attachSnippet));
  } catch (err) {
    next(err);
  }
});

router.get('/widgets/:id', requireAuth, async (req, res, next) => {
  try {
    const widget = await widgetRepo.getWidgetByTenant(req.tenantId, req.params.id);
    if (!widget) return res.status(404).json({ error: 'Widget not found' });
    res.json(attachSnippet(widget));
  } catch (err) {
    next(err);
  }
});

router.patch('/widgets/:id', requireAuth, async (req, res, next) => {
  try {
    const widget = await widgetRepo.updateWidget(req.tenantId, req.params.id, req.body);
    if (!widget) return res.status(404).json({ error: 'Widget not found' });
    res.json(attachSnippet(widget));
  } catch (err) {
    next(err);
  }
});

router.delete('/widgets/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await widgetRepo.deleteWidget(req.tenantId, req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Widget not found' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/stats', requireAuth, async (req, res, next) => {
  try {
    const stats = await submissionRepo.getDashboardStats(req.tenantId);
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

module.exports = router;