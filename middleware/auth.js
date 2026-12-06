const jwt = require("jsonwebtoken");
const userModel = require("../models/user");

function wantsJson(req) {
  return (
    req.xhr ||
    (req.headers.accept && req.headers.accept.includes("application/json"))
  );
}

function getSafeReturnTo(raw, fallback = "/") {
  if (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.startsWith("/\\")
  ) {
    return raw;
  }
  return fallback;
}

function buildUserContext(userDoc) {
  const role = userDoc.role === "senior" ? "senior" : "student";
  const seniorStatus =
    role === "senior" ? userDoc.seniorStatus || "pending" : "none";

  return {
    userid: userDoc._id.toString(),
    _id: userDoc._id,
    email: userDoc.email,
    username: userDoc.username,
    role,
    seniorStatus
  };
}

/**
 * Populates req.currentUser / req.user / res.locals.currentUser if a valid JWT cookie exists.
 * Never rejects unauthenticated requests.
 */
async function attachUser(req, res, next) {
  res.locals.currentUser = null;
  const token = req.cookies && req.cookies.token;
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userDoc = await userModel.findById(decoded.userid).select("-password");
    if (!userDoc) {
      res.clearCookie("token");
      return next();
    }

    const ctx = buildUserContext(userDoc);
    req.currentUser = userDoc;
    req.user = ctx;
    res.locals.currentUser = ctx;
  } catch (err) {
    // Invalid or expired token on public route; proceed unauthenticated
  }
  next();
}

/**
 * Requires an authenticated user backed by an existing database account.
 */
async function isLoggedIn(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  const token = req.cookies && req.cookies.token;

  if (!token) {
    if (wantsJson(req)) {
      return res.status(401).json({ error: "Authentication required" });
    }
    return res.redirect("/");
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userDoc = await userModel.findById(decoded.userid).select("-password");

    if (!userDoc) {
      res.clearCookie("token");
      if (wantsJson(req)) {
        return res.status(401).json({ error: "Session invalid" });
      }
      return res.redirect("/login");
    }

    const ctx = buildUserContext(userDoc);
    req.currentUser = userDoc;
    req.user = ctx;
    res.locals.currentUser = ctx;
    next();
  } catch (err) {
    if (wantsJson(req)) {
      return res.status(401).json({ error: "Invalid or expired session" });
    }
    return res.redirect("/");
  }
}

/**
 * Restricts access to specific user roles (e.g., "student", "senior").
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const role = (req.currentUser && req.currentUser.role) || "student";
    if (!allowedRoles.includes(role)) {
      if (wantsJson(req)) {
        return res.status(403).json({ error: "Forbidden: insufficient role permissions" });
      }
      return res.status(403).render("senior-guidance/error", {
        statusCode: 403,
        title: "Access Denied",
        message: "You do not have permission to access this page.",
        backUrl: role === "senior" ? "/senior/dashboard" : "/profile"
      });
    }
    next();
  };
}

/**
 * Restricts access to seniors whose account has been verified/approved.
 */
function requireApprovedSenior(req, res, next) {
  const role = (req.currentUser && req.currentUser.role) || "student";
  const seniorStatus = req.currentUser && req.currentUser.seniorStatus;

  if (role !== "senior") {
    if (wantsJson(req)) {
      return res.status(403).json({ error: "Forbidden: Senior role required" });
    }
    return res.status(403).render("senior-guidance/error", {
      statusCode: 403,
      title: "Senior Access Required",
      message: "Only verified Senior accounts can perform this action.",
      backUrl: "/senior-guidance"
    });
  }

  if (seniorStatus !== "approved") {
    if (wantsJson(req)) {
      return res.status(403).json({ error: "Senior account pending verification" });
    }
    return res.status(403).render("senior-guidance/error", {
      statusCode: 403,
      title: "Senior Verification Pending",
      message:
        "Your Senior account must be approved before you can publish mentor profiles, post guidance, answer questions, or share resources.",
      backUrl: "/senior/dashboard"
    });
  }

  next();
}

/**
 * Requires authentication for personalized Senior Guidance interactions.
 * When logged out, preserves safe return URL / intended action and redirects to /login.
 */
function requireAuthWithReturn(buildAction) {
  return async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const token = req.cookies && req.cookies.token;

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const userDoc = await userModel.findById(decoded.userid).select("-password");
        if (userDoc) {
          const ctx = buildUserContext(userDoc);
          req.currentUser = userDoc;
          req.user = ctx;
          res.locals.currentUser = ctx;
          return next();
        }
        res.clearCookie("token");
      } catch (err) {
        // Fall through to login redirect
      }
    }

    if (wantsJson(req)) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const action = typeof buildAction === "function" ? buildAction(req) : null;
    const returnTo = getSafeReturnTo(
      action && action.returnTo,
      "/senior-guidance"
    );

    if (action) {
      const signedAction = jwt.sign(action, process.env.JWT_SECRET, {
        expiresIn: "10m"
      });
      res.cookie("pendingAction", signedAction, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 10 * 60 * 1000
      });
    }

    return res.redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  };
}

module.exports = {
  attachUser,
  isLoggedIn,
  requireAuthWithReturn,
  requireRole,
  requireApprovedSenior,
  getSafeReturnTo
};
