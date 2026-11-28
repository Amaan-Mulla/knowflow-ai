
const User = require("../models/user.model");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");

const registerUser = asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    const trimmedName = typeof name === "string" ? name.trim() : "";

    if (!trimmedName || !email || !password) {
        throw new ApiError(400, "All fields are required");
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
        throw new ApiError(409, "User already exists");
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
        name: trimmedName,
        email,
        password: hashedPassword
    });

    const createdUser = {
        id: user._id,
        name: user.name,
        email: user.email
    };

    return res.status(201).json(
        new ApiResponse(
            201,
            createdUser,
            "User registered successfully"
        )
    );
});


const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // 1. Validate input
    if (!email || !password) {
        throw new ApiError(400, "Email and password are required");
    }

    // 2. Find user
    const user = await User.findOne({ email });

    if (!user) {
        throw new ApiError(401, "Invalid email or password");
    }

    // 3. Compare password
    const isPasswordValid = await bcrypt.compare(
        password,
        user.password
    );

    if (!isPasswordValid) {
        throw new ApiError(401, "Invalid email or password");
    }

    // 4. Generate JWT token
    const token = jwt.sign(
        {
            id: user._id,
            tokenVersion: user.tokenVersion
        },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    );

    // 5. Return response
    const loggedInUser = {
        id: user._id,
        name: user.name,
        email: user.email
    };

    return res.status(200).json(
        new ApiResponse(
            200,
            { user: loggedInUser, token },
            "Login successful"
        )
    );
});



const logoutUser = asyncHandler(async (req, res) => {

    await User.findByIdAndUpdate(req.user._id, {
        $inc: { tokenVersion: 1 }
    });

    return res.status(200).json(
        new ApiResponse(
            200,
            {},
            "User logged out successfully"
        )
    );
});



const getCurrentUser = asyncHandler(async (req, res) => {

    return res.status(200).json(
        new ApiResponse(
            200,
            req.user,
            "User details fetched successfully"
        )
    );
});


module.exports = {
    registerUser,
    loginUser,
    getCurrentUser,
    logoutUser
};