require('dotenv').config();

const { Worker } = require('bullmq');
const connectDB = require('../config/database');
const { getBullMQConnection } = require('../config/redis');
const { ORDERS_QUEUE_NAME, deadLetterQueue } = require('../queues/orderQueue');
const Order = require('../models/Order');
const User = require('../models/User');
const { sendPushNotifications } = require('../services/pushNotifications');
const { publishNewOrderEvent } = require('../services/socketEvents');

async function sendOrderCreatedPushNotification(order) {
  const user = await User.findOne({ phone: order.clientPhone });
  if (!user || !Array.isArray(user.pushTokens) || user.pushTokens.length === 0) {
    return;
  }

  await sendPushNotifications(
    user.pushTokens,
    'Comanda noua inregistrata',
    'Comanda ta a fost primita si este in asteptare.',
    {
      orderId: order.orderId,
      status: order.status,
    }
  );
}

async function startWorker() {
  await connectDB();

  const worker = new Worker(
    ORDERS_QUEUE_NAME,
    async (job) => {
      if (job.name !== 'createOrder') {
        console.warn(`[orders-worker] Unknown job name "${job.name}" ignored`);
        return { ignored: true };
      }

      const { orderId } = job.data;
      console.log(`[orders-worker] start jobId=${job.id} orderId=${orderId} attempt=${job.attemptsMade + 1}`);

      const existingOrder = await Order.findOne({ orderId });
      if (existingOrder) {
        console.log(`[orders-worker] idempotent skip orderId=${orderId}`);
        return { duplicate: true, orderId };
      }

      const order = new Order({
        orderId: job.data.orderId,
        idempotencyKey: job.data.idempotencyKey,
        restaurantId: job.data.restaurantId,
        restaurantName: job.data.restaurantName,
        items: job.data.items,
        totalPrice: job.data.totalPrice,
        clientName: job.data.clientName,
        clientPhone: job.data.clientPhone,
        clientAddress: job.data.clientAddress,
        status: job.data.status || 'asteptare',
      });

      const savedOrder = await order.save();
      await publishNewOrderEvent(savedOrder.toObject());
      await sendOrderCreatedPushNotification(savedOrder);

      return {
        orderId,
        mongoId: String(savedOrder._id),
      };
    },
    {
      connection: getBullMQConnection(),
      concurrency: Number(process.env.ORDER_WORKER_CONCURRENCY || 10),
      limiter: {
        max: Number(process.env.ORDER_WORKER_RATE_LIMIT_MAX || 20),
        duration: 1000,
      },
    }
  );

  worker.on('completed', (job, result) => {
    console.log(`[orders-worker] success jobId=${job.id} orderId=${job.data?.orderId}`, result);
  });

  worker.on('failed', async (job, err) => {
    const attempts = job?.opts?.attempts || 1;
    const attemptNumber = (job?.attemptsMade || 0) + 1;
    const willRetry = attemptNumber < attempts;

    console.error(
      `[orders-worker] failure jobId=${job?.id} orderId=${job?.data?.orderId} attempt=${attemptNumber}/${attempts}`,
      err
    );

    if (willRetry) {
      console.warn(`[orders-worker] retry scheduled jobId=${job?.id} nextAttempt=${attemptNumber + 1}`);
      return;
    }

    await deadLetterQueue.add(
      'createOrderFailed',
      {
        failedAt: new Date().toISOString(),
        reason: err?.message,
        stack: err?.stack,
        job: {
          id: job?.id,
          name: job?.name,
          data: job?.data,
          attemptsMade: job?.attemptsMade,
        },
      },
      {
        removeOnComplete: true,
      }
    );
  });

  worker.on('error', (err) => {
    console.error('[orders-worker] worker error', err);
  });

  console.log('[orders-worker] started');
}

startWorker().catch((err) => {
  console.error('[orders-worker] failed to start', err);
  process.exit(1);
});
