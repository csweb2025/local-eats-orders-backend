const jwt = require('jsonwebtoken');

function getBearerToken(req) {
  return req.headers.authorization?.split(' ')[1];
}

function requireRestaurantAuth(req, res, next) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.restaurantId) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    req.auth = decoded;
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
}

function requireQueryRestaurantAccess(req, res, next) {
  const restaurantId = req.query?.restaurantId;
  if (!restaurantId || String(req.auth.restaurantId) !== String(restaurantId)) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  return next();
}

function requireUserAuth(req, res, next) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.userId) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    req.auth = decoded;
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
}

module.exports = {
  requireRestaurantAuth,
  requireQueryRestaurantAccess,
  requireUserAuth,
};
