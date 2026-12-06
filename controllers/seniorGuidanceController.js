const userModel = require("../models/user");
const mentorProfileModel = require("../models/mentorProfile");
const guidancePostModel = require("../models/guidancePost");
const seniorQuestionModel = require("../models/seniorQuestion");
const sharedResourceModel = require("../models/sharedResource");

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getSafeRedirect(target, fallback) {
  if (
    typeof target === "string" &&
    target.startsWith("/") &&
    !target.startsWith("//")
  ) {
    return target;
  }
  return fallback;
}

function wantsJson(req) {
  return (
    req.xhr ||
    (req.headers.accept && req.headers.accept.includes("application/json"))
  );
}

exports.getGuidanceHub = async (req, res) => {
  try {
    const selectedCategory = guidancePostModel.CATEGORIES.includes(req.query.category)
      ? req.query.category
      : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const rawMentors = await mentorProfileModel
      .find({ isPublished: true })
      .populate("user", "username role seniorStatus")
      .sort({ createdAt: -1 });

    const mentors = rawMentors.filter(
      (m) => m.user && m.user.role === "senior" && m.user.seniorStatus === "approved"
    );

    const postFilter = {};
    if (selectedCategory) {
      postFilter.category = selectedCategory;
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      postFilter.$or = [{ title: regex }, { summary: regex }, { content: regex }];
    }

    const guidancePosts = await guidancePostModel
      .find(postFilter)
      .populate("author", "username role seniorStatus")
      .populate("mentorProfile", "fullName department graduationYear profilePicture")
      .sort({ createdAt: -1 });

    const resourceFilter = selectedCategory ? { category: selectedCategory } : {};
    const resources = await sharedResourceModel
      .find(resourceFilter)
      .populate("sharedBy", "username")
      .sort({ createdAt: -1 });

    const recentAnsweredQuestions = await seniorQuestionModel
      .find({ status: "answered" })
      .populate("askedBy", "username")
      .populate("answers.answeredBy", "username")
      .sort({ updatedAt: -1 })
      .limit(5);

    const bookmarkedIds = new Set(
      (req.currentUser && Array.isArray(req.currentUser.bookmarks)
        ? req.currentUser.bookmarks
        : []
      ).map((id) => id.toString())
    );

    res.render("senior-guidance/index", {
      mentors,
      guidancePosts,
      resources,
      recentAnsweredQuestions,
      categories: guidancePostModel.CATEGORIES,
      selectedCategory,
      search,
      bookmarkedIds,
      success: typeof req.query.success === "string" ? req.query.success : "",
      error: typeof req.query.error === "string" ? req.query.error : ""
    });
  } catch (err) {
    console.error("Error loading Senior Guidance hub:", err);
    res.status(500).render("senior-guidance/error", {
      statusCode: 500,
      title: "Unable to Load Senior Guidance",
      message: "Something went wrong while fetching guidance data. Please try again.",
      backUrl: "/"
    });
  }
};

exports.getMentorProfile = async (req, res) => {
  try {
    const mentor = await mentorProfileModel
      .findById(req.params.id)
      .populate("user", "username email role seniorStatus");

    const isOwner =
      req.currentUser &&
      mentor &&
      mentor.user &&
      mentor.user._id.toString() === req.currentUser._id.toString();

    if (
      !mentor ||
      !mentor.user ||
      mentor.user.role !== "senior" ||
      mentor.user.seniorStatus !== "approved" ||
      (!mentor.isPublished && !isOwner)
    ) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Mentor Not Found",
        message: "This mentor profile is unavailable or has not been published yet.",
        backUrl: "/senior-guidance"
      });
    }

    const posts = await guidancePostModel
      .find({ author: mentor.user._id })
      .sort({ createdAt: -1 });

    const resources = await sharedResourceModel
      .find({ sharedBy: mentor.user._id })
      .sort({ createdAt: -1 });

    res.render("senior-guidance/mentor-profile", {
      mentor,
      posts,
      resources,
      isOwner
    });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Mentor Not Found",
        message: "Invalid mentor identifier.",
        backUrl: "/senior-guidance"
      });
    }
    console.error("Error loading mentor profile:", err);
    res.status(500).render("senior-guidance/error", {
      statusCode: 500,
      title: "Server Error",
      message: "Could not load mentor profile.",
      backUrl: "/senior-guidance"
    });
  }
};

exports.getPostDetail = async (req, res) => {
  try {
    const post = await guidancePostModel
      .findById(req.params.id)
      .populate("author", "username role")
      .populate("mentorProfile", "fullName department graduationYear profilePicture currentRoleOrCompany");

    if (!post) {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Guidance Post Not Found",
        message: "The guidance article you are looking for does not exist or was removed.",
        backUrl: "/senior-guidance"
      });
    }

    const relatedPosts = await guidancePostModel
      .find({ category: post.category, _id: { $ne: post._id } })
      .populate("author", "username")
      .populate("mentorProfile", "fullName")
      .sort({ createdAt: -1 })
      .limit(3);

    const isBookmarked = Boolean(
      req.currentUser &&
        Array.isArray(req.currentUser.bookmarks) &&
        req.currentUser.bookmarks.some((id) => id.toString() === post._id.toString())
    );

    res.render("senior-guidance/post-detail", {
      post,
      relatedPosts,
      isBookmarked,
      success: typeof req.query.success === "string" ? req.query.success : ""
    });
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Guidance Post Not Found",
        message: "Invalid guidance post identifier.",
        backUrl: "/senior-guidance"
      });
    }
    console.error("Error loading guidance post:", err);
    res.status(500).render("senior-guidance/error", {
      statusCode: 500,
      title: "Server Error",
      message: "Could not load guidance post.",
      backUrl: "/senior-guidance"
    });
  }
};

exports.submitQuestion = async (req, res) => {
  try {
    const role = (req.currentUser && req.currentUser.role) || "student";
    const redirectTarget =
      req.body.redirectTo === "profile" ? "/profile#my-questions" : "/senior-guidance#ask-senior";

    if (role !== "student") {
      return res.redirect(
        "/senior-guidance?error=" +
          encodeURIComponent("Only student accounts can submit questions. Seniors can answer questions from the Senior Dashboard.") +
          "#ask-senior"
      );
    }

    const questionText = typeof req.body.questionText === "string" ? req.body.questionText.trim() : "";
    const category = typeof req.body.category === "string" ? req.body.category.trim() : "";

    if (questionText.length < 10 || questionText.length > 1000) {
      const base = req.body.redirectTo === "profile" ? "/profile" : "/senior-guidance";
      const hash = req.body.redirectTo === "profile" ? "#my-questions" : "#ask-senior";
      return res.redirect(
        `${base}?error=${encodeURIComponent("Please enter a clear question between 10 and 1000 characters.")}${hash}`
      );
    }

    if (!seniorQuestionModel.CATEGORIES.includes(category)) {
      const base = req.body.redirectTo === "profile" ? "/profile" : "/senior-guidance";
      const hash = req.body.redirectTo === "profile" ? "#my-questions" : "#ask-senior";
      return res.redirect(
        `${base}?error=${encodeURIComponent("Please select a valid category.")}${hash}`
      );
    }

    await seniorQuestionModel.create({
      askedBy: req.currentUser._id,
      questionText,
      category,
      status: "open"
    });

    const base = req.body.redirectTo === "profile" ? "/profile" : "/senior-guidance";
    const hash = req.body.redirectTo === "profile" ? "#my-questions" : "#ask-senior";
    return res.redirect(
      `${base}?success=${encodeURIComponent("Your question has been submitted! Verified seniors will answer it soon.")}${hash}`
    );
  } catch (err) {
    console.error("Error submitting question:", err);
    return res.redirect(
      "/senior-guidance?error=" +
        encodeURIComponent("Failed to submit your question. Please try again.") +
        "#ask-senior"
    );
  }
};

exports.toggleBookmark = async (req, res) => {
  try {
    const post = await guidancePostModel.findById(req.params.id);
    if (!post) {
      if (wantsJson(req)) {
        return res.status(404).json({ error: "Guidance post not found" });
      }
      return res.status(404).render("senior-guidance/error", {
        statusCode: 404,
        title: "Post Not Found",
        message: "Cannot bookmark a guidance post that does not exist.",
        backUrl: "/senior-guidance"
      });
    }

    const user = await userModel.findById(req.currentUser._id);
    if (!user) {
      return res.status(401).redirect("/login");
    }

    const existingIdx = user.bookmarks.findIndex(
      (id) => id.toString() === post._id.toString()
    );
    let bookmarked;
    if (existingIdx === -1) {
      user.bookmarks.push(post._id);
      bookmarked = true;
    } else {
      user.bookmarks.splice(existingIdx, 1);
      bookmarked = false;
    }
    await user.save();

    if (wantsJson(req)) {
      return res.json({ bookmarked, count: user.bookmarks.length });
    }

    const redirectTo = getSafeRedirect(
      req.body.redirectTo,
      `/senior-guidance/posts/${post._id}`
    );
    return res.redirect(redirectTo);
  } catch (err) {
    if (err.name === "CastError") {
      if (wantsJson(req)) {
        return res.status(404).json({ error: "Invalid post ID" });
      }
      return res.status(404).redirect("/senior-guidance");
    }
    console.error("Error toggling bookmark:", err);
    if (wantsJson(req)) {
      return res.status(500).json({ error: "Server error" });
    }
    return res.redirect("/senior-guidance");
  }
};
