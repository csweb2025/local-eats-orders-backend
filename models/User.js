const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  surname: { type: String, trim: true },
  phone: { type: String, trim: true, index: true },
  pushTokens: { type: [String], default: [] },
}, {
  timestamps: true,
  collection: 'users',
});

userSchema.statics.findForPushByPhone = function findForPushByPhone(phone) {
  return this.findOne({ phone }).select('phone pushTokens');
};

userSchema.statics.findOrderClientById = function findOrderClientById(userId) {
  return this.findById(userId).select('name surname phone');
};

module.exports = mongoose.model('User', userSchema);
