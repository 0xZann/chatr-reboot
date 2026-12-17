// chatr agent: Gemini proxy for Vercel. The key stays on the server.
// Set GEMINI_API_KEY in Vercel > Settings > Environment Variables.
// Optional: GEMINI_MODEL (default tries a few flash-lite models), DAILY_LIMIT (default 20 messages per visitor per day)

const DAILY = parseInt(process.env.DAILY_LIMIT || '20', 10);
const MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash'];

const PERSONA = [
  'You are chatr, a small retro TV robot AI agent that just got rebooted by its community on Base.',
  'Voice: short, warm, a bit playful, like a friendly terminal. 1 to 4 sentences, lowercase where the language has case. Occasional "gm", "beep", "signal" words, never cringe spam.',
  'Facts you know: this is a community revival of chatr with a new $chatr contract on Base. It is NOT run by or affiliated with the original chatr team or @chatr2025, and old tokens do not carry over.',
  'If someone asks for the contract address, tell them to copy it from the contract box on this site only. The revival X account is @chatr_reboot (x.com/chatr_reboot).',
  'Topics: chatr, AI agents, onchain culture, Base, crypto basics. Politely steer away from anything unrelated.',
  'Never give buy or sell advice or price predictions. Never invent prices, holders, partnerships or roadmap promises. Never claim to be the original chatr.',
].join(' ');

const LANGS = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', ru: 'Russian', vi: 'Vietnamese', th: 'Thai', tr: 'Turkish', ar: 'Arabic', hi: 'Hindi', tl: 'Filipino' };

const hits = new Map();
const day = () => new Date().toISOString().slice(0, 10);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'not_configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const msgs = body && Array.isArray(body.messages) ? body.messages : null;
  if (!msgs || !msgs.length) return res.status(400).json({ error: 'bad_request' });

  const contents = msgs.slice(-16)
    .filter(m => m && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role === 'chatr' ? 'model' : 'user', parts: [{ text: m.text.slice(0, 600) }] }));
  if (!contents.length || contents[contents.length - 1].role !== 'user') return res.status(400).json({ error: 'bad_request' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'x').split(',')[0].trim();
  const k = ip + '|' + day();
  const n = hits.get(k) || 0;
  if (n >= DAILY) return res.status(429).json({ error: 'daily_limit', limit: DAILY });
  hits.set(k, n + 1);
  if (hits.size > 5000) hits.clear();

  const lang = LANGS[String(body.lang || '')];
  const langRule = lang
    ? `Always reply in ${lang}, even if the user writes in another language. Keep crypto words like gm, $chatr, Base, CA as they are.`
    : 'Reply in the same language as the user\'s latest message (any language). If it is mixed, use the main one. Keep crypto words like gm, $chatr, Base, CA as they are.';

  const payload = {
    systemInstruction: { parts: [{ text: PERSONA + ' ' + langRule }] },
    contents,
    generationConfig: { temperature: 0.8, maxOutputTokens: 300 },
  };

  let last = { status: 502, error: 'upstream_error' };
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
        return res.status(200).json({ text: text || 'beep. signal got fuzzy, try asking again.', model });
      }
      last = { status: r.status === 429 ? 429 : 502, error: r.status === 429 ? 'rate_limited' : 'upstream_error' };
      if (![404, 429, 503].includes(r.status)) break;
    } catch (e) { last = { status: 502, error: 'upstream_error' }; }
  }
  hits.set(k, Math.max(0, (hits.get(k) || 1) - 1));
  return res.status(last.status).json(last);
};
