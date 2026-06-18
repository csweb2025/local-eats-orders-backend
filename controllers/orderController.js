const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const Order = require('../models/Order');
const mongoose = require('mongoose');
const { enqueueOrderCreation } = require('../services/orderService');
const {
  assertOrderQueueReady,
  waitForOrderCreated,
  getOrderProcessingState,
  QueueUnavailableError,
} = require('../services/orderProcessing');
const { notifyOrderStatusChange } = require('../services/orderNotifications');
const { isValidOrderStatus } = require('../utils/orderConstants');
const {
  validateCreateOrderFields,
  validateOrderAgainstRestaurant,
} = require('../utils/orderValidation');

async function createOrder(req, res) {
  try {
    const user = await User.findOrderClientById(req.auth.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
      });
    }

    const fieldError = validateCreateOrderFields(req.body);
    if (fieldError) {
      return res.status(400).json({
        success: false,
        message: fieldError,
      });
    }

    const restaurant = await Restaurant.findById(req.body.restaurantId).select('name menu');
    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: 'Restaurant not found',
      });
    }

    const businessError = validateOrderAgainstRestaurant(req.body, restaurant);
    if (businessError) {
      return res.status(400).json({
        success: false,
        message: businessError,
      });
    }

    await assertOrderQueueReady();

    const trustedBody = {
      ...req.body,
      restaurantName: restaurant.name || req.body.restaurantName || '',
      clientName: `${user.name} ${user.surname}`.trim(),
      clientPhone: user.phone,
      clientAddress: req.body.clientAddress.trim(),
      status: 'asteptare',
    };

    const idempotencyKey =
      req.header('idempotency-key') ||
      req.header('x-idempotency-key') ||
      req.body.idempotencyKey;

    const result = await enqueueOrderCreation({
      body: trustedBody,
      idempotencyKey,
    });

    if (result.duplicate) {
      const existingOrder = await Order.findOne({ orderId: result.orderId });
      return res.status(existingOrder ? 200 : 202).json({
        success: true,
        processed: Boolean(existingOrder),
        message: existingOrder
          ? 'Order already exists'
          : 'Order request already accepted',
        orderId: result.orderId,
        idempotencyKey: result.idempotencyKey,
        order: existingOrder || undefined,
      });
    }

    const createdOrder = await waitForOrderCreated(result.orderId);
    if (createdOrder) {
      return res.status(201).json({
        success: true,
        processed: true,
        message: 'Order created',
        orderId: result.orderId,
        idempotencyKey: result.idempotencyKey,
        order: createdOrder,
      });
    }

    return res.status(202).json({
      success: true,
      processed: false,
      message: 'Order accepted for processing',
      orderId: result.orderId,
      idempotencyKey: result.idempotencyKey,
    });
  } catch (error) {
    if (error instanceof QueueUnavailableError) {
      return res.status(503).json({
        success: false,
        message: error.message,
      });
    }

    console.error('[orders-api] enqueue order failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to enqueue order',
    });
  }
}

async function getClientOrders(req, res) {
  try {
    const user = await User.findOrderClientById(req.auth.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
      });
    }

    const orders = await Order.find({ clientPhone: user.phone }).sort({ createdAt: -1 });

    return res.json({
      success: true,
      data: orders,
    });
  } catch (error) {
    console.error('[orders-api] fetch client orders failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
    });
  }
}

async function trackOrder(req, res) {
  try {
    const user = await User.findOrderClientById(req.auth.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
      });
    }

    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: 'orderId is required',
      });
    }

    const processing = await getOrderProcessingState(orderId);

    if (processing.state === 'created' && processing.order.clientPhone !== user.phone) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    return res.json({
      success: true,
      orderId,
      state: processing.state,
      jobState: processing.jobState,
      order: processing.order || undefined,
    });
  } catch (error) {
    console.error('[orders-api] track order failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to track order',
    });
  }
}

async function updateOrderStatus(req, res) {
  try {
    const { status } = req.body;
    const orderId = req.params.id;

    if (!status) {
      return res.status(400).json({
        success: false,
        message: 'Status is required',
      });
    }

    if (!isValidOrderStatus(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order id',
      });
    }

    const existing = await Order.findById(orderId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    if (String(existing.restaurantId) !== String(req.auth.restaurantId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const order = await Order.findByIdAndUpdate(
      orderId,
      { status },
      { new: true }
    );

    await notifyOrderStatusChange(order, status);

    return res.json({
      success: true,
      order,
    });
  } catch (error) {
    console.error('[orders-api] update order status failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update order status',
    });
  }
}

module.exports = {
  createOrder,
  getClientOrders,
  trackOrder,
  updateOrderStatus,
};
