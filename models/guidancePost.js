const mongoose = require("mongoose");

const GUIDANCE_CATEGORIES = [
  "Placements",
  "Exams",
  "Internships",
  "Career Path",
  "College Life"
];

const guidancePostSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true
    },
    mentorProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "mentorProfile"
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    category: {
      type: String,
      required: true,
      enum: GUIDANCE_CATEGORIES
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 300,
      default: ""
    },
    content: {
      type: String,
      required: true,
      trim: true
    },
    readTimeMinutes: {
      type: Number,
      default: 2
    }
  },
  { timestamps: true }
);

guidancePostSchema.statics.CATEGORIES = GUIDANCE_CATEGORIES;

module.exports = mongoose.model("guidancePost", guidancePostSchema);
