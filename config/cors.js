const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost',
  'https://localhost',
];

function getCorsOrigins() {
  const raw = process.env.CORS_ORIGIN;
  if (raw && String(raw).trim()) {
    return String(raw)
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }
  return DEFAULT_CORS_ORIGINS;
}

module.exports = {
  DEFAULT_CORS_ORIGINS,
  getCorsOrigins,
};
