const { Pool } = require('pg');

const options = {
  connectionString: process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 10000,
};
if (process.env.DATABASE_SSL_CA) {
  const url = new URL(options.connectionString);
  url.searchParams.delete('sslmode');
  options.connectionString = url.toString();
  options.ssl = { ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n'), rejectUnauthorized: true };
}
const pool = new Pool(options);
pool.on('error', error => console.error('Database idle connection error:', error.code || error.name));

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};
