const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  surname: { type: String, trim: true },
  phone: { type: String, trim: true, index: true },
  email: { type: String, trim: true, lowercase: true },
  emailVerified: { type: Boolean, default: false },
  pushTokens: { type: [String], default: [] },
}, {
  timestamps: true,
  collection: 'users',
});

userSchema.statics.findForPushByPhone = function findForPushByPhone(phone) {
  return this.findOne({ phone }).select('phone pushTokens');
};

userSchema.statics.findOrderClientById = function findOrderClientById(userId) {
  return this.findById(userId).select('name surname phone email');
};

module.exports = mongoose.model('User', userSchema);
