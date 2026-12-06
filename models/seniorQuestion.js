const mongoose = require("mongoose");
const guidancePost = require("./guidancePost");

const CATEGORIES = guidancePost.CATEGORIES;

const answerSchema = new mongoose.Schema({
  answeredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
    required: true
  },
  answerText: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2500
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const seniorQuestionSchema = new mongoose.Schema(
  {
    askedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true
    },
    questionText: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    category: {
      type: String,
      required: true,
      enum: CATEGORIES
    },
    status: {
      type: String,
      enum: ["open", "answered"],
      default: "open"
    },
    answers: [answerSchema]
  },
  { timestamps: true }
);

seniorQuestionSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model("seniorQuestion", seniorQuestionSchema);
