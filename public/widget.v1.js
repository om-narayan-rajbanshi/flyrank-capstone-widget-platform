(function () {
  const scriptEl = document.currentScript;
  if (!scriptEl) return;

  const scriptUrl = new URL(scriptEl.src);
  const apiBase = scriptUrl.origin;
  const widgetId =
    scriptEl.getAttribute('data-widget-id') || scriptUrl.searchParams.get('id');

  if (!widgetId) {
    console.error('[WidgetPlatform] Missing data-widget-id or ?id= parameter.');
    return;
  }

  const mount = document.createElement('div');
  mount.id = `wp-widget-${widgetId}`;
  scriptEl.parentNode.insertBefore(mount, scriptEl.nextSibling);

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
  }

  async function init() {
    try {
      const res = await fetch(`${apiBase}/api/public/widgets/${encodeURIComponent(widgetId)}/config`);
      if (!res.ok) throw new Error(`Config fetch failed (${res.status})`);
      const payload = await res.json();
      render(payload.config);
    } catch (err) {
      console.error('[WidgetPlatform] Failed to load widget:', err);
    }
  }

  function render(config) {
    const fieldsHtml = (config.fields || [])
      .map((f) => {
        const req = f.required ? 'required' : '';
        if (f.type === 'textarea') {
          return `
            <label style="display:block;margin-bottom:10px;font-size:13px;font-weight:600;color:#1f2937;">
              ${escapeHtml(f.label)}
              <textarea name="${escapeHtml(f.name)}" ${req} rows="3"
                style="display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:8px 10px;border:1px solid #d1d5db;border-radius:6px;font-family:inherit;"></textarea>
            </label>`;
        }
        return `
          <label style="display:block;margin-bottom:10px;font-size:13px;font-weight:600;color:#1f2937;">
            ${escapeHtml(f.label)}
            <input type="${escapeHtml(f.type || 'text')}" name="${escapeHtml(f.name)}" ${req}
              style="display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:8px 10px;border:1px solid #d1d5db;border-radius:6px;font-family:inherit;" />
          </label>`;
      })
      .join('');

    mount.innerHTML = `
      <div style="max-width:400px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;background:#ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.06);font-family:system-ui,-apple-system,sans-serif;color:#111827;">
        <h3 style="margin:0 0 6px;font-size:18px;">${escapeHtml(config.title)}</h3>
        ${config.description ? `<p style="margin:0 0 14px;font-size:14px;color:#4b5563;">${escapeHtml(config.description)}</p>` : ''}
        <form class="wp-form">
          ${fieldsHtml}
          <!-- Honeypot field: invisible to humans, traps automated bots -->
          <div style="position:absolute;left:-9999px;opacity:0;height:0;overflow:hidden;" aria-hidden="true">
            <label>Website <input type="text" name="_hp_website" tabindex="-1" autocomplete="off" /></label>
          </div>
          <button type="submit"
            style="width:100%;margin-top:6px;padding:10px 14px;background:#111827;color:#ffffff;border:none;border-radius:6px;font-size:14px;font-weight:600;cursor:pointer;">
            ${escapeHtml(config.buttonText || 'Submit')}
          </button>
          <p class="wp-status" style="margin:10px 0 0;font-size:13px;"></p>
        </form>
      </div>
    `;

    const form = mount.querySelector('.wp-form');
    const statusEl = mount.querySelector('.wp-status');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      statusEl.style.color = '#4b5563';
      statusEl.textContent = 'Submitting...';

      const formData = new FormData(form);
      const honeypot = formData.get('_hp_website') || '';
      const data = {};
      for (const [key, value] of formData.entries()) {
        if (key !== '_hp_website') data[key] = String(value);
      }

      try {
        const res = await fetch(`${apiBase}/api/public/submissions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ widgetId, data, _hp_website: String(honeypot) }),
        });
        const result = await res.json();
        if (!res.ok) {
          statusEl.style.color = '#dc2626';
          statusEl.textContent = result.error || 'Submission failed.';
          return;
        }
        statusEl.style.color = '#059669';
        statusEl.textContent = 'Thanks! Your submission was received.';
        form.reset();
      } catch {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = 'Network error. Please try again.';
      }
    });
  }

  init();
})();