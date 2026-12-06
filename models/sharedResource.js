const mongoose = require("mongoose");
const guidancePost = require("./guidancePost");

const CATEGORIES = guidancePost.CATEGORIES;
const RESOURCE_TYPES = [
  "PDF / Notes",
  "Roadmap",
  "Interview Prep",
  "Video / Course",
  "Template",
  "Link"
];

const sharedResourceSchema = new mongoose.Schema(
  {
    sharedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    description: {
      type: String,
      trim: true,
      maxlength: 400,
      default: ""
    },
    url: {
      type: String,
      required: true,
      trim: true
    },
    category: {
      type: String,
      required: true,
      enum: CATEGORIES
    },
    resourceType: {
      type: String,
      enum: RESOURCE_TYPES,
      default: "Link"
    }
  },
  { timestamps: true }
);

sharedResourceSchema.statics.CATEGORIES = CATEGORIES;
sharedResourceSchema.statics.RESOURCE_TYPES = RESOURCE_TYPES;

module.exports = mongoose.model("sharedResource", sharedResourceSchema);
