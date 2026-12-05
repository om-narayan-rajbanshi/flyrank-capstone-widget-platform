async function fetchWithTimeout(url, timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function queryProviderA(ip) {
  if (process.env.GEO_PROVIDER_A_MODE === 'down') {
    throw new Error('Provider A simulated down');
  }
  const targetIp = ip === '127.0.0.1' || ip === '::1' ? '8.8.8.8' : ip;
  const data = await fetchWithTimeout(`http://ip-api.com/json/${encodeURIComponent(targetIp)}?fields=status,country,city`);
  if (data.status !== 'success') throw new Error('Provider A lookup failed');
  return { country: data.country || null, city: data.city || null, provider: 'ip-api' };
}

async function queryProviderB(ip) {
  if (process.env.GEO_PROVIDER_B_MODE === 'down') {
    throw new Error('Provider B simulated down');
  }
  const targetIp = ip === '127.0.0.1' || ip === '::1' ? '8.8.8.8' : ip;
  const data = await fetchWithTimeout(`https://ipapi.co/${encodeURIComponent(targetIp)}/json/`);
  if (data.error) throw new Error('Provider B lookup failed');
  return { country: data.country_name || null, city: data.city || null, provider: 'ipapi' };
}

async function resolveGeo(ip) {
  try {
    return await queryProviderA(ip);
  } catch (errA) {
    console.warn(`[Geo] Provider A failed (${errA.message}), falling back to Provider B...`);
    try {
      return await queryProviderB(ip);
    } catch (errB) {
      console.warn(`[Geo] Provider B failed (${errB.message}), degrading gracefully.`);
      return { country: null, city: null, provider: 'none' };
    }
  }
}

module.exports = { resolveGeo };