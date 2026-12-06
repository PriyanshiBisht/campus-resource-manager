const mongoose = require('mongoose');

if (mongoose.connection.readyState === 0 && process.env.MONGO_URI) {
  mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log("DB connected"))
    .catch(err => console.log(err));
}

const userSchema = mongoose.Schema({
  username: String,
  email: String,
  password: String,
  role: {
    type: String,
    enum: ["student", "senior"],
    default: "student"
  },
  seniorStatus: {
    type: String,
    enum: ["none", "pending", "approved", "rejected"],
    default: "none"
  },
  department: {
    type: String,
    trim: true,
    default: ""
  },
  graduationYear: {
    type: Number
  },
  verificationNote: {
    type: String,
    trim: true,
    default: ""
  },
  posts: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "post"
    }
  ],
  bookmarks: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "guidancePost"
    }
  ]
});

module.exports = mongoose.model('user', userSchema);