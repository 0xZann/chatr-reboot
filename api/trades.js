// chatr: latest trades for one Robinhood Chain pool, from GeckoTerminal (no API key).
// GET /api/trades?pair=<pool address>
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

module.exports = async (req, res) => {
  const pair = String(req.query?.pair || '');
  if (!/^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(pair)) return res.status(400).json({ error: 'bad_request' });
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/robinhood/pools/${pair}/trades`, { headers: { accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new Error('status ' + r.status);
    const j = await r.json();
    const trades = (j.data || []).slice(0, 25).map(x => {
      const a = x.attributes || {}; const buy = a.kind === 'buy';
      return {
        kind: buy ? 'buy' : 'sell',
        time: a.block_timestamp,
        usd: num(a.volume_in_usd),
        amount: num(buy ? a.to_token_amount : a.from_token_amount),
        maker: a.tx_from_address || '',
        tx: a.tx_hash || '',
      };
    });
    res.setHeader('Cache-Control', 'public, s-maxage=8, stale-while-revalidate=20');
    return res.status(200).json({ pair, trades, updated: new Date().toISOString() });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'upstream_unavailable' });
  } finally { clearTimeout(t); }
};
