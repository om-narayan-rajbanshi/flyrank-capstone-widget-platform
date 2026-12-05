const pool = require('../db/pool');

async function createWidget(tenantId, { name, type, config }) {
  const { rows } = await pool.query(
    `INSERT INTO widgets (tenant_id, name, type, config_json)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING *`,
    [tenantId, name, type, JSON.stringify(config)]
  );
  return rows[0];
}

async function listWidgetsByTenant(tenantId) {
  const { rows } = await pool.query(
    `SELECT * FROM widgets WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId]
  );
  return rows;
}

async function getWidgetByTenant(tenantId, widgetId) {
  const { rows } = await pool.query(
    `SELECT * FROM widgets WHERE id = $1 AND tenant_id = $2`,
    [widgetId, tenantId]
  );
  return rows[0] || null;
}

async function updateWidget(tenantId, widgetId, { name, type, config, isActive }) {
  const { rows } = await pool.query(
    `UPDATE widgets
     SET name = COALESCE($3, name),
         type = COALESCE($4, type),
         config_json = COALESCE($5::jsonb, config_json),
         is_active = COALESCE($6, is_active),
         version = version + 1,
         updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2
     RETURNING *`,
    [widgetId, tenantId, name ?? null, type ?? null, config ? JSON.stringify(config) : null, isActive ?? null]
  );
  return rows[0] || null;
}

async function deleteWidget(tenantId, widgetId) {
  const { rowCount } = await pool.query(
    `DELETE FROM widgets WHERE id = $1 AND tenant_id = $2`,
    [widgetId, tenantId]
  );
  return rowCount > 0;
}

async function getPublicWidgetById(widgetId) {
  const { rows } = await pool.query(
    `SELECT id, tenant_id, type, config_json, version, is_active
     FROM widgets
     WHERE id = $1 AND is_active = TRUE`,
    [widgetId]
  );
  return rows[0] || null;
}

module.exports = {
  createWidget,
  listWidgetsByTenant,
  getWidgetByTenant,
  updateWidget,
  deleteWidget,
  getPublicWidgetById,
};