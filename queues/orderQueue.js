const { Queue } = require('bullmq');
const { getBullMQConnection } = require('../config/redis');

const ORDERS_QUEUE_NAME = 'orders';
const DEAD_LETTER_QUEUE_NAME = 'orders_dlq';

const ordersQueue = new Queue(ORDERS_QUEUE_NAME, {
  connection: getBullMQConnection(),
});

const deadLetterQueue = new Queue(DEAD_LETTER_QUEUE_NAME, {
  connection: getBullMQConnection(),
});

async function enqueueCreateOrder(payload) {
  return ordersQueue.add('createOrder', payload, {
    jobId: payload.orderId,
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: Number(process.env.ORDER_JOB_BACKOFF_DELAY_MS || 1000),
    },
    removeOnComplete: true,
    removeOnFail: false,
    delay: Number(payload.delayMs || 0),
  });
}

module.exports = {
  ORDERS_QUEUE_NAME,
  DEAD_LETTER_QUEUE_NAME,
  ordersQueue,
  deadLetterQueue,
  enqueueCreateOrder,
};
