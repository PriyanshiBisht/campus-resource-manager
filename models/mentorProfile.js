const mongoose = require("mongoose");

const mentorProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
      unique: true
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    profilePicture: {
      type: String,
      trim: true,
      default: ""
    },
    department: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    graduationYear: {
      type: Number,
      required: true,
      min: 1990,
      max: 2040
    },
    currentRoleOrCompany: {
      type: String,
      trim: true,
      maxlength: 120,
      default: ""
    },
    skills: [
      {
        type: String,
        trim: true,
        maxlength: 50
      }
    ],
    bio: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    isPublished: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("mentorProfile", mentorProfileSchema);
