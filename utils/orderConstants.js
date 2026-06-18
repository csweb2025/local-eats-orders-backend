const ORDER_STATUSES = ['asteptare', 'preparare', 'livrare', 'livrata', 'anulata'];
const INACTIVE_ORDER_STATUSES = ['livrata', 'anulata'];

function isValidOrderStatus(status) {
  return ORDER_STATUSES.includes(status);
}

module.exports = {
  ORDER_STATUSES,
  INACTIVE_ORDER_STATUSES,
  isValidOrderStatus,
};
