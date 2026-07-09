const express = require('express');
const Order = require('../models/Order');
const mongoose = require('mongoose');
const {
  createOrder,
  getClientOrders,
  trackOrder,
  updateOrderStatus,
} = require('../controllers/orderController');
const {
  requireRestaurantAuth,
  requireQueryRestaurantAccess,
  requireUserAuth,
} = require('../middleware/auth');
const { ordersCreateLimiter } = require('../middleware/security');
const { INACTIVE_ORDER_STATUSES } = require('../utils/orderConstants');

const router = express.Router();

router.get('/', requireRestaurantAuth, requireQueryRestaurantAccess, async (req, res) => {
  try {
    const { restaurantId, activeOnly } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    if (!restaurantId) {
      return res.status(400).json({
        success: false,
        message: 'restaurantId is required',
      });
    }

    const filter = { restaurantId };
    const onlyActive = activeOnly !== 'false';
    if (onlyActive) {
      filter.status = { $nin: INACTIVE_ORDER_STATUSES };
    }

    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    res.json({
      success: true,
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error('Error fetching restaurant orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch restaurant orders',
    });
  }
});

router.get('/history', requireRestaurantAuth, requireQueryRestaurantAccess, async (req, res) => {
  try {
    const { restaurantId } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {
      restaurantId,
      status: { $in: INACTIVE_ORDER_STATUSES },
    };

    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    res.json({
      success: true,
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error('Error fetching order history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order history',
    });
  }
});

router.get('/client', requireUserAuth, getClientOrders);
router.get('/track/:orderId', requireUserAuth, trackOrder);
router.post('/', ordersCreateLimiter, requireUserAuth, createOrder);

router.delete('/:orderId', requireRestaurantAuth, async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order id',
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    if (String(order.restaurantId) !== String(req.auth.restaurantId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden',
      });
    }

    const result = await Order.deleteOne({
      _id: new mongoose.Types.ObjectId(orderId),
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    res.json({
      success: true,
    });
  } catch (error) {
    console.error('Delete order error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete order',
    });
  }
});

router.post('/:id/status', requireRestaurantAuth, updateOrderStatus);

module.exports = router;
