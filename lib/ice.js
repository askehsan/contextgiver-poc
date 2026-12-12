// ICE servers for the browser call: STUN always, plus a TURN relay when configured in .env.
// TURN relays the audio when the two networks cannot reach each other directly (strict NAT, office Wi-Fi, VPN).
//
// Option A, Cloudflare Realtime TURN (short-lived credentials are made here, so the API token never reaches the browser):
//   CF_TURN_KEY_ID, CF_TURN_API_TOKEN
// Option B, any TURN provider with fixed credentials (Metered, Twilio, your own coturn):
//   TURN_URLS (comma separated, e.g. turn:host:3478,turns:host:443?transport=tcp), TURN_USERNAME, TURN_CREDENTIAL

const STUN = { urls: 'stun:stun.l.google.com:19302' };
const TTL = 6 * 3600; // seconds a Cloudflare credential stays valid
let cfCache = null; // { servers, until }

async function cloudflare() {
  if (cfCache && Date.now() < cfCache.until) return cfCache.servers;
  const id = process.env.CF_TURN_KEY_ID;
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.CF_TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: TTL }),
  });
  if (!r.ok) throw new Error(`Cloudflare TURN credentials failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const servers = Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers];
  cfCache = { servers, until: Date.now() + (TTL - 600) * 1000 }; // refresh 10 minutes before expiry
  return servers;
}

function fixed() {
  const urls = String(process.env.TURN_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!urls.length) return [];
  return [{ urls, username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' }];
}

export const turnMode = () =>
  process.env.CF_TURN_KEY_ID && process.env.CF_TURN_API_TOKEN ? 'cloudflare' : process.env.TURN_URLS ? 'fixed' : 'none';

export async function iceServers() {
  const mode = turnMode();
  let turn = [];
  try {
    turn = mode === 'cloudflare' ? await cloudflare() : fixed();
  } catch (e) {
    console.error('TURN config error:', e.message); // the call still tries STUN only
  }
  return { iceServers: [STUN, ...turn], turn: mode !== 'none' && turn.length > 0 };
}
