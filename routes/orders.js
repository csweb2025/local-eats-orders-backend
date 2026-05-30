const express = require('express');
const Order = require('../models/Order');
const mongoose = require('mongoose');
const User = require('../models/User');
const { sendPushNotifications } = require('../services/pushNotifications');
const { createOrder } = require('../controllers/orderController');
const {
  requireRestaurantAuth,
  requireQueryRestaurantAccess,
} = require('../middleware/auth');

const router = express.Router();
const ORDER_STATUSES = ['asteptare', 'preparare', 'livrare', 'livrata', 'anulata'];
const INACTIVE_ORDER_STATUSES = ['livrata', 'anulata'];

// LIST ORDERS BY RESTAURANT (dashboard — active orders by default)
router.get('/', requireRestaurantAuth, requireQueryRestaurantAccess, async (req, res) => {
  try {
    const { restaurantId, activeOnly } = req.query;

    if (!restaurantId) {
      return res.status(400).json({
        success: false,
        message: 'restaurantId is required'
      });
    }

    const filter = { restaurantId };
    const onlyActive = activeOnly !== 'false';
    if (onlyActive) {
      filter.status = { $nin: INACTIVE_ORDER_STATUSES };
    }

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: orders
    });

  } catch (error) {
    console.error('Error fetching restaurant orders:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to fetch restaurant orders'
    });
  }
});

// Paginated finished / cancelled orders (dashboard history tab)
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

router.post('/', createOrder);

router.get('/client', async (req, res) => {
  try {
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'userId is required'
      });
    }

    let orders;

    if (/^\d+$/.test(userId)) {
      orders = await Order.find({ clientPhone: userId })
        .sort({ createdAt: -1 });
    }
    else {
      orders = await Order.find({
        clientName: { $regex: userId, $options: 'i' }
      }).sort({ createdAt: -1 });
    }

    res.json({
      success: true,
      data: orders
    });

  } catch (error) {
    console.error('Error fetching orders:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders'
    });
  }
});

router.delete('/:orderId', requireRestaurantAuth, async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order id'
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    if (String(order.restaurantId) !== String(req.auth.restaurantId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    const result = await Order.deleteOne({
      _id: new mongoose.Types.ObjectId(orderId)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    res.json({
      success: true
    });

  } catch (error) {

    console.error('Delete order error:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to delete order'
    });

  }
});

router.post('/:id/status', requireRestaurantAuth, async (req, res) => {
  try {
    const { status } = req.body;
    const orderId = req.params.id;

    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Status is required"
      });
    }
    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status"
      });
    }

    const existing = await Order.findById(orderId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    if (String(existing.restaurantId) !== String(req.auth.restaurantId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    const order = await Order.findByIdAndUpdate(
      orderId,
      { status },
      { new: true }
    );

    const user = await User.findOne({ phone: order.clientPhone });
    console.log("User found for notification:", user);
    if (user && Array.isArray(user.pushTokens) && user.pushTokens.length) {

      const statusMessages = {
        asteptare: {
          title: "Comandă în așteptare",
          body: "Comanda ta a fost înregistrată și este în așteptare"
        },
        preparare: {
          title: "Se pregătește comanda",
          body: "Bucătarii pregătesc comanda ta 🍕"
        },
        livrare: {
          title: "Curierul este pe drum",
          body: "Comanda ta a plecat către tine 🚗"
        },
        livrata: {
          title: "Comandă livrată",
          body: "Poftă bună! 🍽️"
        },
        anulata: {
          title: "Comandă anulată",
          body: "Din păcate comanda a fost anulată"
        }
      };

      const message = statusMessages[status] || {
        title: "Status comandă",
        body: `Comanda este acum ${status}`
      };
      console.log("Sending notification with message:", message);
      try {
        await sendPushNotifications(
          user.pushTokens,
          message.title,
          message.body,
          {
            orderId: order._id,
            status
          }
        );
      } catch (notificationError) {
        console.error("Push notification send failed:", notificationError);
      }

    }

    res.json({
      success: true,
      order
    });

  } catch (error) {

    console.error("Update status error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update order status"
    });

  }

});

module.exports = router;
