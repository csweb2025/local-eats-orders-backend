const { enqueueOrderCreation } = require('../services/orderService');

async function createOrder(req, res) {
  try {
    const {
      restaurantId,
      items,
      totalPrice,
      clientName,
      clientPhone,
      clientAddress,
    } = req.body;

    if (!restaurantId || !items || !totalPrice || !clientName || !clientPhone || !clientAddress) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields',
      });
    }

    const idempotencyKey =
      req.header('idempotency-key') ||
      req.header('x-idempotency-key') ||
      req.body.idempotencyKey;

    const result = await enqueueOrderCreation({
      body: req.body,
      idempotencyKey,
    });

    return res.status(202).json({
      success: true,
      message: result.duplicate ? 'Order request already accepted' : 'Order accepted for processing',
      orderId: result.orderId,
      idempotencyKey: result.idempotencyKey,
    });
  } catch (error) {
    console.error('[orders-api] enqueue order failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to enqueue order',
    });
  }
}

module.exports = {
  createOrder,
};
