const bcrypt = require('bcryptjs');
const pool = require('./pool');

async function seed() {
  try {
    const passwordHash = await bcrypt.hash('Password123!', 10);

    // Tenant A (Primary demo owner)
    const tenantARes = await pool.query(
      `INSERT INTO tenants (id, email, password_hash)
       VALUES ('11111111-1111-1111-1111-111111111111', 'owner@acme.dev', $1)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING id`,
      [passwordHash]
    );

    // Tenant B (Second tenant to prove strict multi-tenant isolation)
    await pool.query(
      `INSERT INTO tenants (id, email, password_hash)
       VALUES ('22222222-2222-2222-2222-222222222222', 'other@beta.dev', $1)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [passwordHash]
    );

    const tenantAId = tenantARes.rows[0].id;

    // Default Newsletter Signup Widget for Tenant A
    await pool.query(
      `INSERT INTO widgets (id, tenant_id, name, type, config_json)
       VALUES (
         'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
         $1,
         'Product Launch Newsletter',
         'signup',
         $2::jsonb
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        tenantAId,
        JSON.stringify({
          title: 'Join our Early Access List',
          description: 'Get weekly engineering updates straight to your inbox.',
          fields: [
            { name: 'name', label: 'Full Name', type: 'text', required: true },
            { name: 'email', label: 'Work Email', type: 'email', required: true }
          ],
          buttonText: 'Subscribe Now'
        })
      ]
    );

    console.log('Seed completed: owner@acme.dev & other@beta.dev (Password123!)');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();