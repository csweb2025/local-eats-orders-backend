const User = require('../models/User');
const { sendPushNotifications } = require('./pushNotifications');

const STATUS_MESSAGES = {
  asteptare: {
    title: 'Comandă în așteptare',
    body: 'Comanda ta a fost înregistrată și este în așteptare',
  },
  preparare: {
    title: 'Se pregătește comanda',
    body: 'Bucătarii pregătesc comanda ta',
  },
  livrare: {
    title: 'Curierul este pe drum',
    body: 'Comanda ta a plecat către tine',
  },
  livrata: {
    title: 'Comandă livrată',
    body: 'Poftă bună!',
  },
  anulata: {
    title: 'Comandă anulată',
    body: 'Din păcate comanda a fost anulată',
  },
};

function getOrderStatusNotification(status) {
  return STATUS_MESSAGES[status] || {
    title: 'Status comandă',
    body: `Comanda este acum ${status}`,
  };
}

function getOrderNotificationData(order, status) {
  return {
    orderId: order.orderId || String(order._id),
    status,
  };
}

async function notifyOrderStatusChange(order, status) {
  const user = await User.findForPushByPhone(order.clientPhone);
  if (!user || user.pushTokens.length === 0) {
    return;
  }

  const message = getOrderStatusNotification(status);

  try {
    await sendPushNotifications(
      user.pushTokens,
      message.title,
      message.body,
      getOrderNotificationData(order, status)
    );
  } catch (error) {
    console.error('[order-notifications] status push failed:', error);
  }
}

async function notifyOrderCreated(order) {
  await notifyOrderStatusChange(order, order.status || 'asteptare');
}

module.exports = {
  getOrderStatusNotification,
  notifyOrderCreated,
  notifyOrderStatusChange,
};
