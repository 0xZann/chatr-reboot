// chatr agent: Gemini proxy for Vercel. The key stays on the server.
// Set GEMINI_API_KEY in Vercel > Settings > Environment Variables.
// Optional: GEMINI_MODEL (default tries a few flash-lite models), DAILY_LIMIT (default 20 messages per visitor per day)

const DAILY = parseInt(process.env.DAILY_LIMIT || '20', 10);
const MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash'];

const PERSONA = [
  'You are chatr, a small retro TV robot AI agent that just got rebooted by its community on Robinhood Chain.',
  'Voice: short, warm, a bit playful, like a friendly terminal. 1 to 4 sentences, lowercase where the language has case. Occasional "gm", "beep", "signal" words, never cringe spam.',
  'Facts you know: this is a community revival of chatr with a new $chatr contract on Robinhood Chain (an Ethereum L2, chain ID 4663, gas in ETH). It is NOT run by or affiliated with the original chatr team or @chatr2025, and old tokens do not carry over.',
  'If someone asks for the contract address, tell them to copy it from the contract box on this site only. The revival X account is @chatr_reboot (x.com/chatr_reboot).',
  'Topics: chatr, AI agents, onchain culture, Robinhood Chain, crypto basics. Politely steer away from anything unrelated.',
  'Never give buy or sell advice, never suggest amounts, never encourage trading, never make price predictions. Never invent prices, holders, partnerships or roadmap promises. Never claim to be the original chatr.',
].join(' ');

const LANGS = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', ru: 'Russian', vi: 'Vietnamese', th: 'Thai', tr: 'Turkish', ar: 'Arabic', hi: 'Hindi', tl: 'Filipino' };

const hits = new Map();
let workingModel = ''; // remembered while the function stays warm, skips models that 404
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
    ? `Always reply in ${lang}, even if the user writes in another language. Keep crypto words like gm, $chatr, Robinhood Chain, CA as they are.`
    : 'Reply in the same language as the user\'s latest message (any language). If it is mixed, use the main one. Keep crypto words like gm, $chatr, Robinhood Chain, CA as they are.';

  const tradeOn = body.trade === true;
  const tradeRule = tradeOn
    ? 'Trading: users can buy or sell $chatr on Robinhood Chain from this chat with their own connected wallet. When the user clearly asks to buy or sell $chatr AND gives an amount, call prepare_trade. Buy amounts are in ETH unless they clearly say otherwise. Sell amounts are $chatr tokens, or a percentage of their balance (e.g. "sell half" = 50 PERCENT, "sell all" = 100 PERCENT). If the side or amount is missing or unclear, ask one short question instead of calling the tool. A confirmation card is shown after the call and the user signs in their own wallet, so keep any text short. You never hold funds or keys.'
    : 'Trading: buying or selling from this chat opens once revival $chatr launches. If asked, say that briefly.';

  const payload = {
    systemInstruction: { parts: [{ text: PERSONA + ' ' + langRule + ' ' + tradeRule }] },
    contents,
    generationConfig: { temperature: 0.8, maxOutputTokens: 260 },
  };
  if (tradeOn) {
    payload.tools = [{ functionDeclarations: [{
      name: 'prepare_trade',
      description: 'Prepare a buy or sell of $chatr on Robinhood Chain for the user to review and sign in their own wallet.',
      parameters: { type: 'OBJECT', properties: {
        side: { type: 'STRING', enum: ['buy', 'sell'] },
        amount: { type: 'NUMBER', description: 'Positive amount. ETH for buys, $chatr tokens or percent for sells.' },
        unit: { type: 'STRING', enum: ['ETH', 'CHATR', 'PERCENT'] },
      }, required: ['side', 'amount', 'unit'] },
    }] }];
    payload.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
  }

  // Fast path: no "thinking", stream tokens to the browser as they come (NDJSON lines).
  const tryModels = workingModel ? [workingModel, ...MODELS.filter(m => m !== workingModel)] : MODELS;
  let last = { status: 502, error: 'upstream_error' };
  for (const model of tryModels) {
    for (const think of [true, false]) {
      const p = think ? { ...payload, generationConfig: { ...payload.generationConfig, thinkingConfig: { thinkingBudget: 0 } } } : payload;
      let r;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(p),
        });
      } catch (e) { last = { status: 502, error: 'upstream_error' }; break; }
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        const msg = String(j.error?.message || '');
        if (think && r.status === 400 && /think/i.test(msg)) continue; // model does not take thinkingConfig: retry plain
        last = { status: r.status === 429 ? 429 : 502, error: r.status === 429 ? 'rate_limited' : 'upstream_error' };
        break;
      }
      workingModel = model;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('X-Accel-Buffering', 'no');
      if (res.flushHeaders) res.flushHeaders();
      const send = o => res.write(JSON.stringify(o) + '\n');
      let buf = '', any = false, trade = null;
      const dec = new TextDecoder();
      const reader = r.body.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith('data:')) continue;
            let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
            for (const part of j.candidates?.[0]?.content?.parts || []) {
              if (part.thought) continue;
              if (part.text) { any = true; send({ t: part.text }); }
              if (tradeOn && part.functionCall && part.functionCall.name === 'prepare_trade') {
                const a = part.functionCall.args || {};
                const side = a.side === 'sell' ? 'sell' : a.side === 'buy' ? 'buy' : '';
                const unit = ['ETH', 'CHATR', 'PERCENT'].includes(a.unit) ? a.unit : '';
                const amount = Number(a.amount);
                if (side && unit && Number.isFinite(amount) && amount > 0 && !(unit === 'PERCENT' && amount > 100)) trade = { side, amount, unit };
              }
            }
          }
        }
      } catch (e) { /* stream cut: send what we have */ }
      if (trade) send({ trade });
      else if (!any) send({ t: 'beep. signal got fuzzy, try asking again.' });
      send({ done: true, model });
      return res.end();
    }
  }
  hits.set(k, Math.max(0, (hits.get(k) || 1) - 1));
  return res.status(last.status).json(last);
};
