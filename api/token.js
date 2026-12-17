// chatr: live stats for $chatr on Base, from DexScreener (no API key).
// GET /api/token            uses CHATR_CA from env
// GET /api/token?ca=0x...   any Base token (handy for testing before launch)
module.exports = async (req, res) => {
  const ca = String(req.query?.ca || process.env.CHATR_CA || '0xffc6a93d1ec15684a2fefabc69b031cd73e2cccc').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(ca)) { res.setHeader('Cache-Control', 'no-store'); return res.status(404).json({ error: 'not_launched' }); }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${ca}`, { headers: { accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new Error('status ' + r.status);
    const j = await r.json();
    const pairs = (j.pairs || []).filter(p => p.chainId === 'base');
    pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    const p = pairs[0];
    if (!p) { res.setHeader('Cache-Control', 'public, s-maxage=15'); return res.status(404).json({ error: 'no_pair_yet', ca }); }
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
    return res.status(200).json({
      ca, pair: p.pairAddress, url: p.url, dex: p.dexId,
      base: p.baseToken, quote: p.quoteToken,
      priceUsd: p.priceUsd, marketCap: p.marketCap, fdv: p.fdv,
      liquidityUsd: p.liquidity?.usd, volume: p.volume, txns: p.txns,
      priceChange: p.priceChange, createdAt: p.pairCreatedAt,
      updated: new Date().toISOString(),
    });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'upstream_unavailable' });
  } finally { clearTimeout(t); }
};
