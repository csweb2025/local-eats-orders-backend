const { getRedisClient } = require('../config/redis');

const ORDER_EVENTS_CHANNEL = 'orders:events';

async function publishNewOrderEvent(order) {
  const redisClient = await getRedisClient();
  await redisClient.publish(
    ORDER_EVENTS_CHANNEL,
    JSON.stringify({
      type: 'new-order',
      restaurantId: String(order.restaurantId),
      payload: order,
    })
  );
}

module.exports = {
  ORDER_EVENTS_CHANNEL,
  publishNewOrderEvent,
};
