const pool = require('../db/pool');

async function insertSubmission({ widgetId, tenantId, payload, ipHash, geoCountry, geoCity, geoProvider }) {
  const { rows } = await pool.query(
    `INSERT INTO submissions (widget_id, tenant_id, payload_json, ip_hash, geo_country, geo_city, geo_provider)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
     RETURNING *`,
    [widgetId, tenantId, JSON.stringify(payload), ipHash, geoCountry, geoCity, geoProvider]
  );
  return rows[0];
}

async function updateSideEffectStatus(submissionId, status) {
  await pool.query(
    `UPDATE submissions SET side_effect_status = $2 WHERE id = $1`,
    [submissionId, status]
  );
}

async function getDashboardStats(tenantId) {
  const [totalRes, perWidgetRes, geoRes, recentRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM submissions WHERE tenant_id = $1`, [tenantId]),
    pool.query(
      `SELECT w.id AS widget_id, w.name, COUNT(s.id)::int AS count
       FROM widgets w
       LEFT JOIN submissions s ON s.widget_id = w.id
       WHERE w.tenant_id = $1
       GROUP BY w.id, w.name
       ORDER BY count DESC`,
      [tenantId]
    ),
    pool.query(
      `SELECT COALESCE(geo_country, 'Unknown') AS country, COUNT(*)::int AS count
       FROM submissions
       WHERE tenant_id = $1
       GROUP BY country
       ORDER BY count DESC`,
      [tenantId]
    ),
    pool.query(
      `SELECT id, widget_id, payload_json, geo_country, geo_city, geo_provider, side_effect_status, created_at
       FROM submissions
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [tenantId]
    ),
  ]);

  return {
    totalSubmissions: totalRes.rows[0].total,
    byWidget: perWidgetRes.rows,
    byCountry: geoRes.rows,
    recentSubmissions: recentRes.rows,
  };
}

module.exports = {
  insertSubmission,
  updateSideEffectStatus,
  getDashboardStats,
};