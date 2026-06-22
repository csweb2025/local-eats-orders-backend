const { Emitter } = require('@socket.io/redis-emitter');
const { createConnectedDuplicate } = require('../config/redis');

let emitterPromise;

async function getEmitter() {
  if (!emitterPromise) {
    emitterPromise = (async () => {
      const client = await createConnectedDuplicate();
      return new Emitter(client);
    })();
  }
  return emitterPromise;
}

async function publishNewOrderEvent(order) {
  const emitter = await getEmitter();
  const room = `restaurant_${order.restaurantId}`;
  emitter.to(room).emit('newOrder', order);
}

module.exports = {
  publishNewOrderEvent,
};
