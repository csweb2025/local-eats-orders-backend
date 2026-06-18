const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  description: { type: String, trim: true },
}, { _id: true });

const productCategorySchema = new mongoose.Schema({
  name: { type: String, trim: true },
  products: { type: [productSchema], default: [] },
}, { _id: true });

const restaurantSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  menu: { type: [productCategorySchema], default: [] },
}, {
  collection: 'restaurants',
});

module.exports = mongoose.model('Restaurant', restaurantSchema);
