const express = require("express");
const router = express.Router();
const { isLoggedIn, requireRole, requireApprovedSenior } = require("../middleware/auth");
const seniorDashboardController = require("../controllers/seniorDashboardController");

module.exports = function createSeniorDashboardRouter(upload) {
  const handleProfileUpload = (req, res, next) => {
    upload.single("profilePicture")(req, res, (err) => {
      if (err) {
        console.error("Profile image upload error:", err);
        return res.redirect(
          "/senior/dashboard?error=" +
            encodeURIComponent("Image upload failed (check Cloudinary config or use an image URL).")
        );
      }
      next();
    });
  };

  router.get(
    "/senior/dashboard",
    isLoggedIn,
    requireRole("senior"),
    seniorDashboardController.getSeniorDashboard
  );

  router.post(
    "/senior/verification",
    isLoggedIn,
    requireRole("senior"),
    seniorDashboardController.updateVerificationRequest
  );

  router.post(
    "/senior/profile",
    isLoggedIn,
    requireApprovedSenior,
    handleProfileUpload,
    seniorDashboardController.upsertMentorProfile
  );

  router.post(
    "/senior/posts",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.createGuidancePost
  );

  router.get(
    "/senior/posts/:id/edit",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.getEditGuidancePost
  );

  router.post(
    "/senior/posts/:id/edit",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.updateGuidancePost
  );

  router.post(
    "/senior/posts/:id/delete",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.deleteGuidancePost
  );

  router.post(
    "/senior/questions/:id/answer",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.answerQuestion
  );

  router.post(
    "/senior/resources",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.createSharedResource
  );

  router.post(
    "/senior/resources/:id/delete",
    isLoggedIn,
    requireApprovedSenior,
    seniorDashboardController.deleteSharedResource
  );

  // Guard GET on POST-only senior mutation routes cleanly
  router.get(
    [
      "/senior/verification",
      "/senior/profile",
      "/senior/posts",
      "/senior/posts/:id/delete",
      "/senior/questions/:id/answer",
      "/senior/resources",
      "/senior/resources/:id/delete"
    ],
    isLoggedIn,
    (req, res) => {
      res.status(405).send("Method Not Allowed");
    }
  );

  return router;
};
