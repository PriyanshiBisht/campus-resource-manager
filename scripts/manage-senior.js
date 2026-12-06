require("dotenv").config();
const mongoose = require("mongoose");
const userModel = require("../models/user");

async function main() {
  const [, , command, emailArg] = process.argv;

  if (!process.env.MONGO_URI) {
    console.error("Error: MONGO_URI is not set in .env");
    process.exit(1);
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGO_URI);
  }

  try {
    if (command === "list") {
      const seniors = await userModel
        .find({ role: "senior" })
        .select("username email seniorStatus department graduationYear verificationNote");
      if (seniors.length === 0) {
        console.log("No senior accounts found.");
      } else {
        console.table(
          seniors.map((s) => ({
            username: s.username,
            email: s.email,
            status: s.seniorStatus,
            department: s.department || "-",
            graduationYear: s.graduationYear || "-",
            note: s.verificationNote || "-"
          }))
        );
      }
    } else if (command === "approve" || command === "reject") {
      if (!emailArg) {
        console.error(`Usage: node scripts/manage-senior.js ${command} <email>`);
        process.exitCode = 1;
        return;
      }

      const email = emailArg.trim().toLowerCase();
      const user = await userModel.findOne({ email });
      if (!user) {
        console.error(`No user found with email: ${email}`);
        process.exitCode = 1;
        return;
      }

      user.role = "senior";
      user.seniorStatus = command === "approve" ? "approved" : "rejected";
      await user.save();
      console.log(`Updated ${user.email}: role=${user.role}, seniorStatus=${user.seniorStatus}`);
    } else {
      console.log("Usage:");
      console.log("  node scripts/manage-senior.js list");
      console.log("  node scripts/manage-senior.js approve <email>");
      console.log("  node scripts/manage-senior.js reject <email>");
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
