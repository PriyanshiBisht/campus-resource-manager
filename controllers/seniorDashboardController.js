const userModel = require("../models/user");
const mentorProfileModel = require("../models/mentorProfile");
const guidancePostModel = require("../models/guidancePost");
const seniorQuestionModel = require("../models/seniorQuestion");
const sharedResourceModel = require("../models/sharedResource");

function isValidHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function parseSkills(rawSkills) {
  if (typeof rawSkills !== "string") return [];
  return rawSkills
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 15);
}

function computeReadTime(content) {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

exports.getSeniorDashboard = async (req, res) => {
  try {
    const isApproved = req.currentUser.seniorStatus === "approved";
    const mentorProfile = await mentorProfileModel.findOne({ user: req.currentUser._id });

    if (!isApproved) {
      return res.render("senior-guidance/senior-dashboard", {
        isApproved: false,
        seniorStatus: req.currentUser.seniorStatus || "pending",
        mentorProfile,
        myPosts: [],
        questions: [],
        myResources: [],
        categories: guidancePostModel.CATEGORIES,
        resourceTypes: sharedResourceModel.RESOURCE_TYPES,
        questionFilter: "all",
        stats: { posts: 0, openQuestions: 0, answeredQuestions: 0, resources: 0 },
        success: typeof req.query.success === "string" ? req.query.success : "",
        error: typeof req.query.error === "string" ? req.query.error : ""
      });
    }

    const questionFilter = ["open", "answered"].includes(req.query.qStatus)
      ? req.query.qStatus
      : "all";

    const qQuery = questionFilter === "all" ? {} : { status: questionFilter };

    const [myPosts, questions, allQuestionsCount, openQuestionsCount, myResources] =
      await Promise.all([
        guidancePostModel.find({ author: req.currentUser._id }).sort({ createdAt: -1 }),
        seniorQuestionModel
          .find(qQuery)
          .populate("askedBy", "username")
          .populate("answers.answeredBy", "username")
          .sort({ status: -1, createdAt: -1 }),
        seniorQuestionModel.countDocuments(),
        seniorQuestionModel.countDocuments({ status: "open" }),
        sharedResourceModel.find({ sharedBy: req.currentUser._id }).sort({ createdAt: -1 })
      ]);

    res.render("senior-guidance/senior-dashboard", {
      isApproved: true,
      seniorStatus: "approved",
      mentorProfile,
      myPosts,
      questions,
      myResources,
      categories: guidancePostModel.CATEGORIES,
      resourceTypes: sharedResourceModel.RESOURCE_TYPES,
      questionFilter,
      stats: {
        posts: myPosts.length,
        openQuestions: openQuestionsCount,
        answeredQuestions: allQuestionsCount - openQuestionsCount,
        resources: myResources.length
      },
      success: typeof req.query.success === "string" ? req.query.success : "",
      error: typeof req.query.error === "string" ? req.query.error : ""
    });
  } catch (err) {
    console.error("Error loading senior dashboard:", err);
    res.status(500).render("senior-guidance/error", {
      statusCode: 500,
      title: "Dashboard Error",
      message: "Unable to load the Senior Dashboard.",
      backUrl: "/senior-guidance"
    });
  }
};

exports.updateVerificationRequest = async (req, res) => {
  try {
    const department = typeof req.body.department === "string" ? req.body.department.trim() : "";
    const verificationNote =
      typeof req.body.verificationNote === "string" ? req.body.verificationNote.trim() : "";
    const gradYearNum = req.body.graduationYear ? Number(req.body.graduationYear) : undefined;

    if (!department || department.length > 100) {
      return res.redirect(
        "/senior/dashboard?error=" + encodeURIComponent("Please enter a valid department.")
      );
    }

    if (
      gradYearNum !== undefined &&
      (!Number.isInteger(gradYearNum) || gradYearNum < 1990 || gradYearNum > 2040)
    ) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Please enter a valid graduation year (1990-2040).")
      );
    }

    await userModel.findByIdAndUpdate(req.currentUser._id, {
      department,
      graduationYear: gradYearNum,
      verificationNote: verificationNote.slice(0, 300)
    });

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Verification details updated. Your account remains pending admin review.")
    );
  } catch (err) {
    console.error("Error updating verification details:", err);
    return res.redirect(
      "/senior/dashboard?error=" + encodeURIComponent("Could not update verification details.")
    );
  }
};

exports.upsertMentorProfile = async (req, res) => {
  try {
    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const department = typeof req.body.department === "string" ? req.body.department.trim() : "";
    const graduationYear = Number(req.body.graduationYear);
    const currentRoleOrCompany =
      typeof req.body.currentRoleOrCompany === "string"
        ? req.body.currentRoleOrCompany.trim()
        : "";
    const bio = typeof req.body.bio === "string" ? req.body.bio.trim() : "";
    const skills = parseSkills(req.body.skills);
    const isPublished = req.body.isPublished === "on" || req.body.isPublished === "true";

    if (!fullName || fullName.length > 100) {
      return res.redirect(
        "/senior/dashboard?error=" + encodeURIComponent("Full name is required (max 100 chars).")
      );
    }
    if (!department || department.length > 100) {
      return res.redirect(
        "/senior/dashboard?error=" + encodeURIComponent("Department is required.")
      );
    }
    if (!Number.isInteger(graduationYear) || graduationYear < 1990 || graduationYear > 2040) {
      return res.redirect(
        "/senior/dashboard?error=" + encodeURIComponent("Graduation year must be between 1990 and 2040.")
      );
    }
    if (!bio || bio.length < 15 || bio.length > 1000) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Bio must be between 15 and 1000 characters.")
      );
    }

    const existing = await mentorProfileModel.findOne({ user: req.currentUser._id });
    let profilePicture = existing ? existing.profilePicture : "";

    if (req.file && req.file.path) {
      profilePicture = req.file.path;
    } else if (typeof req.body.profilePictureUrl === "string" && req.body.profilePictureUrl.trim()) {
      const candidateUrl = req.body.profilePictureUrl.trim();
      if (!isValidHttpUrl(candidateUrl)) {
        return res.redirect(
          "/senior/dashboard?error=" +
            encodeURIComponent("Profile picture URL must start with http:// or https://")
        );
      }
      profilePicture = candidateUrl;
    }

    const profile = await mentorProfileModel.findOneAndUpdate(
      { user: req.currentUser._id },
      {
        user: req.currentUser._id,
        fullName,
        department,
        graduationYear,
        currentRoleOrCompany,
        skills,
        bio,
        profilePicture,
        isPublished
      },
      { upsert: true, new: true, runValidators: true }
    );

    await guidancePostModel.updateMany(
      { author: req.currentUser._id },
      { mentorProfile: profile._id }
    );

    return res.redirect(
      "/senior/dashboard?success=" + encodeURIComponent("Mentor profile saved successfully!")
    );
  } catch (err) {
    console.error("Error saving mentor profile:", err);
    return res.redirect(
      "/senior/dashboard?error=" + encodeURIComponent("Failed to save mentor profile.")
    );
  }
};

exports.createGuidancePost = async (req, res) => {
  try {
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    const category = typeof req.body.category === "string" ? req.body.category.trim() : "";
    const rawSummary = typeof req.body.summary === "string" ? req.body.summary.trim() : "";
    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";

    if (title.length < 5 || title.length > 160) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Post title must be between 5 and 160 characters.") +
          "#posts-section"
      );
    }
    if (!guidancePostModel.CATEGORIES.includes(category)) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Please choose a valid guidance category.") +
          "#posts-section"
      );
    }
    if (content.length < 30) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Post content must be at least 30 characters.") +
          "#posts-section"
      );
    }

    const summary =
      rawSummary || (content.length > 160 ? content.slice(0, 157) + "..." : content);
    const mentorProfile = await mentorProfileModel.findOne({ user: req.currentUser._id });

    await guidancePostModel.create({
      author: req.currentUser._id,
      mentorProfile: mentorProfile ? mentorProfile._id : undefined,
      title,
      category,
      summary: summary.slice(0, 300),
      content,
      readTimeMinutes: computeReadTime(content)
    });

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Guidance post published!") +
        "#posts-section"
    );
  } catch (err) {
    console.error("Error creating guidance post:", err);
    return res.redirect(
      "/senior/dashboard?error=" +
        encodeURIComponent("Could not publish guidance post.") +
        "#posts-section"
    );
  }
};

exports.getEditGuidancePost = async (req, res) => {
  try {
    const post = await guidancePostModel.findById(req.params.id);
    if (!post) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Post Not Found",
        message: "This guidance post does not exist.",
        backUrl: "/senior/dashboard"
      });
    }

    if (post.author.toString() !== req.currentUser._id.toString()) {
      return res.status(403).render("senior-guidance/error", {
        statusCode: 403,
        title: "Unauthorized",
        message: "You can only edit guidance posts that you created.",
        backUrl: "/senior/dashboard"
      });
    }

    res.render("senior-guidance/edit-post", {
      post,
      categories: guidancePostModel.CATEGORIES,
      error: typeof req.query.error === "string" ? req.query.error : ""
    });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Post Not Found",
        message: "Invalid guidance post ID.",
        backUrl: "/senior/dashboard"
      });
    }
    console.error("Error loading edit post view:", err);
    res.status(500).render("senior-guidance/error", {
      statusCode: 500,
      title: "Server Error",
      message: "Unable to load post editor.",
      backUrl: "/senior/dashboard"
    });
  }
};

exports.updateGuidancePost = async (req, res) => {
  try {
    const post = await guidancePostModel.findById(req.params.id);
    if (!post) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Post Not Found",
        message: "This guidance post does not exist.",
        backUrl: "/senior/dashboard"
      });
    }

    if (post.author.toString() !== req.currentUser._id.toString()) {
      return res.status(403).render("senior-guidance/error", {
        statusCode: 403,
        title: "Unauthorized",
        message: "You can only update guidance posts that you created.",
        backUrl: "/senior/dashboard"
      });
    }

    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    const category = typeof req.body.category === "string" ? req.body.category.trim() : "";
    const rawSummary = typeof req.body.summary === "string" ? req.body.summary.trim() : "";
    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";

    if (title.length < 5 || title.length > 160) {
      return res.redirect(
        `/senior/posts/${post._id}/edit?error=` +
          encodeURIComponent("Title must be between 5 and 160 characters.")
      );
    }
    if (!guidancePostModel.CATEGORIES.includes(category)) {
      return res.redirect(
        `/senior/posts/${post._id}/edit?error=` + encodeURIComponent("Invalid category.")
      );
    }
    if (content.length < 30) {
      return res.redirect(
        `/senior/posts/${post._id}/edit?error=` +
          encodeURIComponent("Content must be at least 30 characters.")
      );
    }

    post.title = title;
    post.category = category;
    post.summary = (rawSummary || (content.length > 160 ? content.slice(0, 157) + "..." : content)).slice(0, 300);
    post.content = content;
    post.readTimeMinutes = computeReadTime(content);
    await post.save();

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Guidance post updated!") +
        "#posts-section"
    );
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).redirect("/senior/dashboard");
    }
    console.error("Error updating guidance post:", err);
    return res.redirect(
      "/senior/dashboard?error=" + encodeURIComponent("Failed to update guidance post.")
    );
  }
};

exports.deleteGuidancePost = async (req, res) => {
  try {
    const post = await guidancePostModel.findById(req.params.id);
    if (!post) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Post Not Found",
        message: "Guidance post not found.",
        backUrl: "/senior/dashboard"
      });
    }

    if (post.author.toString() !== req.currentUser._id.toString()) {
      return res.status(403).render("senior-guidance/error", {
        statusCode: 403,
        title: "Unauthorized",
        message: "You can only delete guidance posts that you created.",
        backUrl: "/senior/dashboard"
      });
    }

    await guidancePostModel.findByIdAndDelete(post._id);
    await userModel.updateMany(
      { bookmarks: post._id },
      { $pull: { bookmarks: post._id } }
    );

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Guidance post deleted.") +
        "#posts-section"
    );
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).redirect("/senior/dashboard");
    }
    console.error("Error deleting guidance post:", err);
    return res.redirect(
      "/senior/dashboard?error=" + encodeURIComponent("Failed to delete guidance post.")
    );
  }
};

exports.answerQuestion = async (req, res) => {
  try {
    const question = await seniorQuestionModel.findById(req.params.id);
    if (!question) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Question Not Found",
        message: "The student question could not be found.",
        backUrl: "/senior/dashboard"
      });
    }

    const answerText = typeof req.body.answerText === "string" ? req.body.answerText.trim() : "";
    if (answerText.length < 5 || answerText.length > 2500) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Answer must be between 5 and 2500 characters.") +
          "#questions-section"
      );
    }

    question.answers.push({
      answeredBy: req.currentUser._id,
      answerText
    });
    question.status = "answered";
    await question.save();

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Answer posted successfully!") +
        "#questions-section"
    );
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).redirect("/senior/dashboard");
    }
    console.error("Error answering question:", err);
    return res.redirect(
      "/senior/dashboard?error=" +
        encodeURIComponent("Could not submit answer.") +
        "#questions-section"
    );
  }
};

exports.createSharedResource = async (req, res) => {
  try {
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    const url = typeof req.body.url === "string" ? req.body.url.trim() : "";
    const category = typeof req.body.category === "string" ? req.body.category.trim() : "";
    const resourceType =
      typeof req.body.resourceType === "string" ? req.body.resourceType.trim() : "Link";
    const description =
      typeof req.body.description === "string" ? req.body.description.trim() : "";

    if (title.length < 3 || title.length > 140) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Resource title must be between 3 and 140 characters.") +
          "#resources-section"
      );
    }
    if (!isValidHttpUrl(url)) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Resource URL must be a valid http:// or https:// link.") +
          "#resources-section"
      );
    }
    if (!sharedResourceModel.CATEGORIES.includes(category)) {
      return res.redirect(
        "/senior/dashboard?error=" +
          encodeURIComponent("Please select a valid resource category.") +
          "#resources-section"
      );
    }

    const safeType = sharedResourceModel.RESOURCE_TYPES.includes(resourceType)
      ? resourceType
      : "Link";

    await sharedResourceModel.create({
      sharedBy: req.currentUser._id,
      title,
      url,
      category,
      resourceType: safeType,
      description: description.slice(0, 400)
    });

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Resource shared successfully!") +
        "#resources-section"
    );
  } catch (err) {
    console.error("Error sharing resource:", err);
    return res.redirect(
      "/senior/dashboard?error=" +
        encodeURIComponent("Failed to share resource.") +
        "#resources-section"
    );
  }
};

exports.deleteSharedResource = async (req, res) => {
  try {
    const resource = await sharedResourceModel.findById(req.params.id);
    if (!resource) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Resource Not Found",
        message: "Shared resource not found.",
        backUrl: "/senior/dashboard"
      });
    }

    if (resource.sharedBy.toString() !== req.currentUser._id.toString()) {
      return res.status(403).render("senior-guidance/error", {
        statusCode: 403,
        title: "Unauthorized",
        message: "You can only delete resources that you shared.",
        backUrl: "/senior/dashboard"
      });
    }

    await sharedResourceModel.findByIdAndDelete(resource._id);

    return res.redirect(
      "/senior/dashboard?success=" +
        encodeURIComponent("Resource removed.") +
        "#resources-section"
    );
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).redirect("/senior/dashboard");
    }
    console.error("Error deleting resource:", err);
    return res.redirect(
      "/senior/dashboard?error=" +
        encodeURIComponent("Failed to remove resource.") +
        "#resources-section"
    );
  }
};
