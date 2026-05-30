const { randomUUID } = require('crypto');
const { getRedisClient } = require('../config/redis');
const { enqueueCreateOrder } = require('../queues/orderQueue');

const IDEMPOTENCY_TTL_SECONDS = Number(process.env.ORDER_IDEMPOTENCY_TTL_SECONDS || 24 * 60 * 60);

function normalizeOrderPayload(body) {
  return {
    restaurantId: body.restaurantId,
    restaurantName: (body.restaurantName || '').trim(),
    items: body.items,
    totalPrice: body.totalPrice,
    clientName: body.clientName,
    clientPhone: body.clientPhone,
    clientAddress: body.clientAddress,
    status: body.status || 'asteptare',
    delayMs: body.delayMs,
  };
}

async function enqueueOrderCreation({ body, idempotencyKey }) {
  const redisClient = await getRedisClient();
  const orderId = body.orderId || randomUUID();
  const resolvedIdempotencyKey = idempotencyKey || orderId || randomUUID();
  const idempotencyRedisKey = `orders:idempotency:${resolvedIdempotencyKey}`;

  const didSetIdempotency = await redisClient.set(
    idempotencyRedisKey,
    orderId,
    { NX: true, EX: IDEMPOTENCY_TTL_SECONDS }
  );

  if (!didSetIdempotency) {
    const existingOrderId = await redisClient.get(idempotencyRedisKey);
    return {
      accepted: false,
      duplicate: true,
      orderId: existingOrderId || orderId,
      idempotencyKey: resolvedIdempotencyKey,
    };
  }

  const payload = {
    orderId,
    idempotencyKey: resolvedIdempotencyKey,
    ...normalizeOrderPayload(body),
  };

  try {
    await enqueueCreateOrder(payload);
  } catch (error) {
    await redisClient.del(idempotencyRedisKey);
    throw error;
  }

  return {
    accepted: true,
    duplicate: false,
    orderId,
    idempotencyKey: resolvedIdempotencyKey,
  };
}

module.exports = {
  enqueueOrderCreation,
};
