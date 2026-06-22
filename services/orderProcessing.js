const Order = require('../models/Order');
const { ordersQueue } = require('../queues/orderQueue');

const ORDER_CREATE_WAIT_MS = Number(process.env.ORDER_CREATE_WAIT_MS || 2000);
const ORDER_CREATE_POLL_MS = Number(process.env.ORDER_CREATE_POLL_MS || 200);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class QueueUnavailableError extends Error {
  constructor(message = 'Order processing is temporarily unavailable') {
    super(message);
    this.name = 'QueueUnavailableError';
    this.statusCode = 503;
  }
}

async function assertOrderQueueReady() {
  const workers = await ordersQueue.getWorkers();
  if (!workers.length) {
    throw new QueueUnavailableError();
  }
}

async function waitForOrderCreated(orderId, maxWaitMs = ORDER_CREATE_WAIT_MS) {
  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline) {
    const order = await Order.findOne({ orderId });
    if (order) {
      return order;
    }
    await sleep(ORDER_CREATE_POLL_MS);
  }

  return null;
}

async function getOrderProcessingState(orderId) {
  const order = await Order.findOne({ orderId });
  if (order) {
    return { state: 'created', order };
  }

  const job = await ordersQueue.getJob(orderId);
  if (!job) {
    return { state: 'not_found' };
  }

  const jobState = await job.getState();
  if (jobState === 'failed') {
    return { state: 'failed', jobState };
  }

  if (jobState === 'completed') {
    const completedOrder = await Order.findOne({ orderId });
    if (completedOrder) {
      return { state: 'created', order: completedOrder };
    }
    return { state: 'processing', jobState };
  }

  return { state: 'processing', jobState };
}

module.exports = {
  ORDER_CREATE_WAIT_MS,
  QueueUnavailableError,
  assertOrderQueueReady,
  waitForOrderCreated,
  getOrderProcessingState,
};
