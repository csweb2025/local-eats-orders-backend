const mongoose = require('mongoose');

const PACKAGING_FEE_PER_ITEM = 1;
const PRICE_EPSILON = 0.01;

function normalizeName(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function findMenuProduct(restaurant, productName) {
  const target = normalizeName(productName);
  if (!target || !Array.isArray(restaurant?.menu)) {
    return null;
  }

  for (const category of restaurant.menu) {
    for (const product of category.products || []) {
      if (normalizeName(product.name) === target) {
        return product;
      }
    }
  }

  return null;
}

function computeOrderTotal(items) {
  const itemsTotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const packagingTotal = items.reduce(
    (sum, item) => sum + item.quantity * PACKAGING_FEE_PER_ITEM,
    0
  );

  return itemsTotal + packagingTotal;
}

function validateCreateOrderFields(body) {
  const {
    restaurantId,
    items,
    totalPrice,
    clientAddress,
  } = body;

  if (!restaurantId || !items || totalPrice == null || !clientAddress) {
    return 'Missing required fields';
  }

  if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
    return 'Invalid restaurantId';
  }

  if (!Array.isArray(items) || items.length === 0) {
    return 'Order must contain at least one item';
  }

  if (typeof totalPrice !== 'number' || !Number.isFinite(totalPrice) || totalPrice <= 0) {
    return 'Invalid totalPrice';
  }

  const address = typeof clientAddress === 'string' ? clientAddress.trim() : '';
  if (!address) {
    return 'clientAddress is required';
  }

  for (const item of items) {
    const productName = typeof item?.productName === 'string' ? item.productName.trim() : '';
    const quantity = item?.quantity;
    const price = item?.price;

    if (!productName) {
      return 'Each item must have a productName';
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      return 'Each item must have a positive integer quantity';
    }

    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
      return 'Each item must have a valid price';
    }
  }

  return null;
}

function validateOrderAgainstRestaurant(body, restaurant) {
  for (const item of body.items) {
    const menuProduct = findMenuProduct(restaurant, item.productName);
    if (!menuProduct) {
      return `Product not found on menu: ${item.productName}`;
    }

    if (Math.abs(menuProduct.price - item.price) > PRICE_EPSILON) {
      return `Invalid price for ${item.productName}`;
    }
  }

  const expectedTotal = computeOrderTotal(body.items);
  if (Math.abs(expectedTotal - body.totalPrice) > PRICE_EPSILON) {
    return 'totalPrice does not match order items';
  }

  return null;
}

module.exports = {
  PACKAGING_FEE_PER_ITEM,
  computeOrderTotal,
  findMenuProduct,
  validateCreateOrderFields,
  validateOrderAgainstRestaurant,
};
