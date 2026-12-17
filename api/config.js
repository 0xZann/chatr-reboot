// chatr: public settings, read from Vercel environment variables.
// CHATR_CA     contract address of revival $chatr on Base (leave empty before launch)
// X_URL        your X profile link, e.g. https://x.com/yourhandle
// GEMINI_API_KEY (secret) only checked for presence here
module.exports = (req, res) => {
  const ca = String(process.env.CHATR_CA || '').trim();
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  res.status(200).json({
    ca: /^0x[0-9a-fA-F]{40}$/.test(ca) ? ca : '',
    xUrl: String(process.env.X_URL || '').trim(),
    agentEnabled: !!process.env.GEMINI_API_KEY,
  });
};
