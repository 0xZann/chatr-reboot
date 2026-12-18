// chatr: public settings, read from Vercel environment variables.
// CHATR_CA          contract address of revival $chatr on Robinhood Chain (leave empty before launch)
// X_URL             your X profile link (optional, the site already links @chatr_reboot)
// REOWN_PROJECT_ID  Reown / WalletConnect project id (public by design, needed for Connect wallet)
// GEMINI_API_KEY    (secret) only checked for presence here
// TRADE_ENABLED     set to "false" to switch chat trading off
module.exports = (req, res) => {
  const ca = String(process.env.CHATR_CA || '').trim(); // revival $chatr on Robinhood Chain: set CHATR_CA (or put the address here) at launch
  const okCa = /^0x[0-9a-fA-F]{40}$/.test(ca) ? ca : '';
  const pid = String(process.env.REOWN_PROJECT_ID || '8b9a58eb58db0f17c584b163ed27a362').trim(); // Reown project id (public), env overrides
  const off = String(process.env.TRADE_ENABLED || '').toLowerCase() === 'false';
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  res.status(200).json({
    ca: okCa,
    xUrl: String(process.env.X_URL || '').trim(),
    agentEnabled: !!process.env.GEMINI_API_KEY,
    reownProjectId: pid,
    walletEnabled: !!pid,
    tradeEnabled: !!pid && !!okCa && !off,
  });
};
