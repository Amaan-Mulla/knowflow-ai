
const jwt = require("jsonwebtoken");

const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const User = require("../models/user.model");

const verifyJWT = asyncHandler(async (req, res, next) => {

    // 1. Extract token from Authorization header
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
        throw new ApiError(401, "Unauthorized request");
    }

    // 2. Verify JWT
    let decodedToken;

    try {
        decodedToken = jwt.verify(
            token,
            process.env.JWT_SECRET
        );
    } catch (error) {
        throw new ApiError(401, "Invalid or expired access token");
    }

    // 3. Find user using the ID stored in JWT
    const user = await User.findById(decodedToken.id)
        .select("-password");

    if (!user) {
        throw new ApiError(401, "User not found");
    }

    // 4. Check whether the token is still valid
    if (decodedToken.tokenVersion !== user.tokenVersion) {
        throw new ApiError(401, "Session expired. Please login again");
    }

    // 5. Attach user to request
    req.user = user;

    // 6. Continue to the next middleware/controller
    next();
});

module.exports = verifyJWT;
