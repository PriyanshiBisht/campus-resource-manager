const cookieParser = require('cookie-parser');
const express = require('express');
const app = express();
require("dotenv").config();
const Groq = require("groq-sdk");
const userModel = require("./models/user");
const postModel = require("./models/post");
const itemModel = require("./models/item");
const commentModel = require("./models/comment");
const guidancePostModel = require("./models/guidancePost");
const seniorQuestionModel = require("./models/seniorQuestion");
const { attachUser, isLoggedIn, getSafeReturnTo } = require("./middleware/auth");
const seniorGuidanceRoutes = require("./routes/seniorGuidanceRoutes");
const createSeniorDashboardRouter = require("./routes/seniorDashboardRoutes");
const cloudinary = require("cloudinary").v2;

cloudinary.config({
   cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});
const multer = require("multer");
const { CloudinaryStorage } = require("multer-storage-cloudinary");


const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "campussync",
    allowed_formats: ["jpg", "png", "jpeg"]
  }
});

const upload = multer({ storage });
app.set("view engine","ejs");
const path = require("path");
app.use(express.static("public"));
app.use(express.json());
app.use(express.urlencoded({extended:true}));
app.use(cookieParser());
const bcrypt = require('bcrypt');
const jwt = require ('jsonwebtoken');

if (!process.env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET environment variable is not set. Exiting.");
  process.exit(1);
}

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days in milliseconds
};

const crypto = require('crypto');

// CSRF Protection Middleware
app.use((req, res, next) => {
  let csrfSecret = req.cookies && req.cookies._csrf;
  if (!csrfSecret) {
    csrfSecret = crypto.randomBytes(32).toString("hex");
    res.cookie("_csrf", csrfSecret, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });
    if (req.cookies) {
      req.cookies._csrf = csrfSecret;
    }
  }

  const csrfToken = crypto.createHmac("sha256", process.env.JWT_SECRET).update(csrfSecret).digest("hex");
  res.locals.csrfToken = csrfToken;

  const originalRender = res.render;
  res.render = function (view, options, callback) {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    options = options || {};
    if (typeof options === "object" && !options.csrfToken) {
      options.csrfToken = csrfToken;
    }
    return originalRender.call(this, view, options, callback);
  };

  if (req.method === "POST") {
    const clientToken = req.body?._csrf || req.query?._csrf || req.headers["x-csrf-token"] || req.headers["csrf-token"];

    if (!clientToken || typeof clientToken !== "string") {
      return res.status(403).send("CSRF token missing or invalid");
    }

    const expectedBuffer = Buffer.from(csrfToken);
    const clientBuffer = Buffer.from(clientToken);

    if (clientBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(clientBuffer, expectedBuffer)) {
      return res.status(403).send("CSRF token missing or invalid");
    }
  }

  next();
});
app.get('/', attachUser, (req,res)=>{
    res.render("index", {
      error: typeof req.query.error === "string" ? req.query.error : ""
    });
});
app.get('/login', attachUser, (req,res)=>{
    const returnTo = getSafeReturnTo(req.query.next, "");
    res.render("login", {
      error: typeof req.query.error === "string" ? req.query.error : "",
      returnTo
    });
});
app.get('/create', isLoggedIn, (req,res)=>{
    res.render("create");
});
app.get('/sell', isLoggedIn, (req,res)=>{
    res.render("sell");
});
app.get("/profile", isLoggedIn, async (req, res) => {
  try {
    let user = await userModel.findById(req.user.userid).select("-password");

    let myPosts = await postModel.find({
      user: req.user.userid
    }).populate("user");

    let myQuestions = await seniorQuestionModel
      .find({ askedBy: req.user.userid })
      .populate("answers.answeredBy", "username")
      .sort({ createdAt: -1 });

    let bookmarkedPosts = await guidancePostModel
      .find({ _id: { $in: user.bookmarks || [] } })
      .populate("author", "username")
      .populate("mentorProfile", "fullName department graduationYear")
      .sort({ createdAt: -1 });

    res.render("profile", {
      myPosts,
      user,
      myQuestions,
      bookmarkedPosts,
      categories: guidancePostModel.CATEGORIES,
      success: typeof req.query.success === "string" ? req.query.success : "",
      error: typeof req.query.error === "string" ? req.query.error : ""
    });
  } catch (err) {
    console.error("Error loading profile:", err);
    res.status(500).send("Server error");
  }
});
app.get("/like/:id",isLoggedIn,async(req,res)=>{
let post= await postModel.findOne({  _id:req.params.id }).populate("user");
if(post.likes.indexOf(req.user.userid)===-1){
post.likes.push(req.user.userid);
}
else{
    post.likes.splice(post.likes.indexOf(req.user.userid),1);
}
 await post.save(); 
 res.json({ liked: post.likes.includes(req.user.userid), likesCount: post.likes.length });
});
app.post("/delete/:id", isLoggedIn, async (req, res) => {
  try {
    let post = await postModel.findById(req.params.id);

    if (!post) return res.status(404).send("Post not found");

    if (!post.user || post.user.toString() !== req.user.userid.toString()) {
      return res.status(403).send("Unauthorized");
    }

    await postModel.findByIdAndDelete(req.params.id);
    res.redirect("/profile");
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).send("Post not found");
    }
    console.error(err);
    res.status(500).send("Server error");
  }
});
app.get("/edit/:id", isLoggedIn, async (req, res) => {
  let post = await postModel.findById(req.params.id);

  if (!post) return res.send("Post not found");
  if (post.user.toString() !== req.user.userid.toString()) {
    return res.send("Unauthorized");
  }

  res.render("edit", { post });
});
app.post("/edit/:id", isLoggedIn, async (req, res) => {
  let post = await postModel.findById(req.params.id);

  if (!post) return res.send("Post not found");

  if (post.user.toString() !== req.user.userid.toString()) {
    return res.send("Unauthorized");
  }

  await postModel.findByIdAndUpdate(req.params.id, {
    content: req.body.content,
    category: req.body.category
  });

  res.redirect("/profile");
});
app.get("/discussion", isLoggedIn, async (req, res) => {
  let filter = {};
  if (req.query.category) filter.category = req.query.category;
  let posts = await postModel.find(filter).populate("user").sort({ createdAt: -1 });
  let allPosts = await postModel.find();
  let counts = {
    all: allPosts.length,
    internship: allPosts.filter(p => p.category === "internship").length,
    events: allPosts.filter(p => p.category === "events").length,
    general: allPosts.filter(p => p.category === "general").length
  };
  let comments = await commentModel.find().populate("user").sort({ createdAt: 1 });
  
  res.render("discussion", { posts, user: req.user, selectedCategory: req.query.category || "", counts, comments });
});

app.post('/register', async (req, res) => {
  try {
    const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const rawRole = typeof req.body.role === "string" ? req.body.role.trim().toLowerCase() : "student";
    const role = rawRole === "senior" ? "senior" : "student";

    if (!username || !email || !password) {
      return res.status(400).render("index", {
        error: "Username, email, and password are required."
      });
    }

    if (password.length < 4) {
      return res.status(400).render("index", {
        error: "Password must be at least 4 characters."
      });
    }

    const existingUser = await userModel.findOne({ email });
    if (existingUser) {
      return res.status(409).render("index", {
        error: "An account with this email is already registered."
      });
    }

    const department =
      role === "senior" && typeof req.body.department === "string"
        ? req.body.department.trim().slice(0, 100)
        : "";
    const verificationNote =
      role === "senior" && typeof req.body.verificationNote === "string"
        ? req.body.verificationNote.trim().slice(0, 300)
        : "";
    let graduationYear;
    if (role === "senior" && req.body.graduationYear) {
      const yr = Number(req.body.graduationYear);
      if (Number.isInteger(yr) && yr >= 1990 && yr <= 2040) {
        graduationYear = yr;
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);

    const user = await userModel.create({
      username,
      email,
      password: hash,
      role,
      seniorStatus: role === "senior" ? "pending" : "none",
      department,
      graduationYear,
      verificationNote
    });

    const token = jwt.sign(
      { email: user.email, userid: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    res.cookie("token", token, COOKIE_OPTIONS);

    if (user.role === "senior") {
      return res.redirect("/senior/dashboard");
    }
    return res.redirect("/profile");
  } catch (err) {
    console.error("Registration error:", err);
    return res.status(500).render("index", {
      error: "Registration failed. Please try again."
    });
  }
});

app.post('/login', async (req, res) => {
  const returnTo = getSafeReturnTo(req.body.returnTo, "");
  try {
    const rawEmail = typeof req.body.email === "string" ? req.body.email.trim() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!rawEmail || !password) {
      return res.status(400).render("login", {
        error: "Please enter both email and password.",
        returnTo
      });
    }

    let user = await userModel.findOne({ email: rawEmail });
    if (!user && rawEmail !== rawEmail.toLowerCase()) {
      user = await userModel.findOne({ email: rawEmail.toLowerCase() });
    }
    if (!user) {
      return res.status(401).render("login", {
        error: "Invalid email or password.",
        returnTo
      });
    }

    const result = await bcrypt.compare(password, user.password);
    if (!result) {
      return res.status(401).render("login", {
        error: "Invalid email or password.",
        returnTo
      });
    }

    const userRole = user.role === "senior" ? "senior" : "student";
    const token = jwt.sign(
      { email: user.email, userid: user._id, role: userRole },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    res.cookie("token", token, COOKIE_OPTIONS);

    const pendingCookie = req.cookies && req.cookies.pendingAction;
    if (pendingCookie) {
      res.clearCookie("pendingAction");
      try {
        const action = jwt.verify(pendingCookie, process.env.JWT_SECRET);
        if (action && action.type === "question") {
          const safeTarget = getSafeReturnTo(action.returnTo, "/senior-guidance#ask-senior");
          if (userRole !== "student") {
            return res.redirect(
              "/senior-guidance?error=" +
                encodeURIComponent("Only student accounts can submit questions. Seniors can answer questions from the Senior Dashboard.") +
                "#ask-senior"
            );
          }
          const qText = typeof action.questionText === "string" ? action.questionText.trim() : "";
          const qCat = typeof action.category === "string" ? action.category.trim() : "";
          if (qText.length >= 10 && qText.length <= 1000 && seniorQuestionModel.CATEGORIES.includes(qCat)) {
            await seniorQuestionModel.create({
              askedBy: user._id,
              questionText: qText,
              category: qCat,
              status: "open"
            });
            const base = safeTarget.startsWith("/profile") ? "/profile" : "/senior-guidance";
            const hash = safeTarget.startsWith("/profile") ? "#my-questions" : "#ask-senior";
            return res.redirect(
              `${base}?success=${encodeURIComponent("Your question has been submitted! Verified seniors will answer it soon.")}${hash}`
            );
          }
          return res.redirect(safeTarget);
        }

        if (action && action.type === "bookmark" && action.postId) {
          const post = await guidancePostModel.findById(action.postId).catch(() => null);
          if (post) {
            const alreadySaved = (user.bookmarks || []).some(
              (id) => id.toString() === post._id.toString()
            );
            if (!alreadySaved) {
              user.bookmarks.push(post._id);
              await user.save();
            }
          }
          return res.redirect(
            getSafeReturnTo(action.returnTo, `/senior-guidance/posts/${action.postId}`)
          );
        }
      } catch (actionErr) {
        // Ignore expired/invalid pendingAction cookie and fall back to normal redirect
      }
    }

    if (returnTo && (!returnTo.startsWith("/senior/") || userRole === "senior")) {
      return res.redirect(returnTo);
    }

    if (userRole === "senior") {
      return res.redirect("/senior/dashboard");
    }
    return res.redirect("/profile");
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).render("login", {
      error: "Login failed. Please try again.",
      returnTo
    });
  }
});
app.get('/logout',(req,res)=>{
res.clearCookie("token", COOKIE_OPTIONS);
res.clearCookie("pendingAction");
res.redirect("/login");
});
app.post("/create-post", isLoggedIn, async (req, res) => {
    let { content, category } = req.body;

    let user = await userModel.findOne({email:req.user.email});

    let post = await postModel.create({
        user: user._id,
        content,
        category
    });
user.posts.push(post._id);
await user.save();
    res.redirect("/discussion");
});
app.post("/sell", isLoggedIn, upload.single("image"), async (req, res) => {

  try {
    const { title, description, email, contact, price } = req.body;

    console.log(req.file); 

    await itemModel.create({
      user: req.user.userid,
      title,
      description,
      email,
      price,
      contact,
      image: req.file.path // ⭐ Cloudinary URL
    });

    res.redirect("/marketplace");

  } catch (err) {
    console.log(err);
    res.send("Error uploading item");
  }
});
app.post("/deleteitem/:id", isLoggedIn, async (req, res) => {
  try {
    const item = await itemModel.findById(req.params.id);

    if (!item) {
      return res.status(404).send("Item not found");
    }

    if (!item.user || item.user.toString() !== req.user.userid.toString()) {
      return res.status(403).send("Unauthorized");
    }

    await itemModel.findByIdAndDelete(req.params.id);
    res.redirect("/marketplace");
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).send("Item not found");
    }
    console.error(err);
    res.status(500).send("Server error");
  }
});
app.get("/marketplace", isLoggedIn, async (req, res) => {
  
const search = req.query.search || "";
const items = await itemModel.find(
  search ? { title: { $regex: search, $options: "i" } } : {}
).populate("user").sort({ createdAt: -1 });
const user = await userModel.findById(req.user.userid);
res.render("marketplace", { items, user, search });
});
app.post("/generate-post", isLoggedIn, async (req, res) => {
  const { idea } = req.body;
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const result = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [{ role: "user", content: `You are a helpful assistant for a college campus app. A student has this rough idea for a discussion post: "${idea}". Write a clear, engaging, well-structured post in 3-4 sentences. Only return the post text, nothing else.` }]
  });
  res.json({ content: result.choices[0].message.content });
});
app.post("/generate-description", isLoggedIn, async (req, res) => {
  const { title } = req.body;
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const result = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [{ role: "user", content: `You are a helpful assistant for a college campus marketplace. A student is selling: "${title}". Write a short, attractive item description in 2-3 sentences for the listing. Only return the description text, nothing else.` }]
  });
  res.json({ content: result.choices[0].message.content });
});
app.post("/comment/:postId", isLoggedIn, async (req, res) => {
  const comment = await commentModel.create({
    content: req.body.content,
    user: req.user.userid,
    post: req.params.postId
  });
  res.redirect("/discussion");
});

app.post("/deletecomment/:id", isLoggedIn, async (req, res) => {
  try {
    const comment = await commentModel.findById(req.params.id);

    if (!comment) {
      return res.status(404).send("Comment not found");
    }

    if (!comment.user || comment.user.toString() !== req.user.userid.toString()) {
      return res.status(403).send("Unauthorized");
    }

    await commentModel.findByIdAndDelete(req.params.id);
    res.redirect("/discussion");
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(404).send("Comment not found");
    }
    console.error(err);
    res.status(500).send("Server error");
  }
});

app.use(seniorGuidanceRoutes);
app.use(createSeniorDashboardRouter(upload));

app.get(["/delete/:id", "/deleteitem/:id", "/deletecomment/:id"], (req, res) => {
  res.status(405).send("Method Not Allowed: Deletion must be performed via POST with CSRF protection");
});

const PORT = process.env.PORT || 3000; 
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});