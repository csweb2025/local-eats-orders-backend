const { createClient } = require('redis');

const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';
let sharedClientPromise;

function getBullMQConnection() {
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: parsed.pathname ? Number(parsed.pathname.replace('/', '')) || 0 : 0,
    maxRetriesPerRequest: null,
  };
}

async function getRedisClient() {
  if (!sharedClientPromise) {
    const client = createClient({ url: redisUrl });
    sharedClientPromise = client.connect().then(() => client);
  }
  return sharedClientPromise;
}

async function createConnectedDuplicate() {
  const baseClient = await getRedisClient();
  const duplicate = baseClient.duplicate();
  await duplicate.connect();
  return duplicate;
}

module.exports = {
  redisUrl,
  getBullMQConnection,
  getRedisClient,
  createConnectedDuplicate,
};
