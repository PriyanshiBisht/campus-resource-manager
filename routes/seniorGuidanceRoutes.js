const express = require("express");
const router = express.Router();
const {
  attachUser,
  requireAuthWithReturn,
  getSafeReturnTo
} = require("../middleware/auth");
const seniorGuidanceController = require("../controllers/seniorGuidanceController");

router.get("/senior-guidance", attachUser, seniorGuidanceController.getGuidanceHub);
router.get("/senior-guidance/mentors/:id", attachUser, seniorGuidanceController.getMentorProfile);
router.get("/senior-guidance/posts/:id", attachUser, seniorGuidanceController.getPostDetail);

router.post(
  "/senior-guidance/questions",
  requireAuthWithReturn((req) => ({
    type: "question",
    questionText: typeof req.body.questionText === "string" ? req.body.questionText.trim() : "",
    category: typeof req.body.category === "string" ? req.body.category.trim() : "",
    returnTo: req.body.redirectTo === "profile" ? "/profile#my-questions" : "/senior-guidance#ask-senior"
  })),
  seniorGuidanceController.submitQuestion
);

router.post(
  "/senior-guidance/posts/:id/bookmark",
  requireAuthWithReturn((req) => ({
    type: "bookmark",
    postId: req.params.id,
    returnTo: getSafeReturnTo(
      req.body.redirectTo,
      `/senior-guidance/posts/${req.params.id}`
    )
  })),
  seniorGuidanceController.toggleBookmark
);

router.get(
  "/senior-guidance/posts/:id/bookmark",
  requireAuthWithReturn((req) => ({
    type: "bookmark",
    postId: req.params.id,
    returnTo: `/senior-guidance/posts/${req.params.id}`
  })),
  (req, res) => {
    res.redirect(`/senior-guidance/posts/${req.params.id}`);
  }
);

module.exports = router;
