const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Numele este obligatoriu'],
    trim: true
  },
  surname: {
    type: String,
    required: [true, 'Prenumele este obligatoriu'],
    trim: true
  },
  phone: {
    type: String,
    required: [true, 'Numărul de telefon este obligatoriu'],
    trim: true,
    unique: true,
    match: [/^07\d{8}$/, 'Număr de telefon invalid (trebuie să fie format românesc, ex: 07xxxxxxxx)']
  },
  password: {
    type: String,
    required: [true, 'Parola este obligatorie'],
    minlength: [4, 'Parola trebuie să aibă cel puțin 4 caractere']
  },
  address: {
    type: String,
    required: false,
    trim: true
  },
  whitelist: {
    type: Boolean,
    required: false,
    default: false
  },
  registrationDate: {
    type: Date,
    default: Date.now
  },
  lastLogin: {
    type: Date,
    required: false
  },
  pushTokens: {
    type: [String],
    required: false,
    default: []
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('User', userSchema);
