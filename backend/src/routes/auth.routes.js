
const express = require("express");

const router = express.Router();

const { registerUser, loginUser, getCurrentUser, logoutUser } = require("../controllers/auth.controller");
const verifyJWT = require("../middlewares/auth.middleware");

// Register user
router.post("/register", registerUser);
router.post("/login", loginUser);

// Protected route
router.get("/me", verifyJWT, getCurrentUser);
router.post("/logout", verifyJWT, logoutUser);

module.exports = router;
