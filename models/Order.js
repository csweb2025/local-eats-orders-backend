const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  productName: { type: String, required: true },
  quantity: { type: Number, required: true },
  price: { type: Number, required: true }
});

const orderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  idempotencyKey: { type: String, required: true, index: true },
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
  restaurantName: { type: String, default: '' },
  items: [orderItemSchema],
  totalPrice: { type: Number, required: true },
  clientName: { type: String, required: true },
  clientPhone: { type: String, required: true },
  clientAddress: { type: String, required: true },
  status: {
    type: String,
    enum: ['asteptare', 'preparare', 'livrare', 'livrata', 'anulata'],
    default: 'asteptare'
  },
  createdAt: { type: Date, default: Date.now }
});

// Dashboard: active orders for a restaurant (status filter + sort)
orderSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
// Mobile: order history by phone, newest first
orderSchema.index({ clientPhone: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
