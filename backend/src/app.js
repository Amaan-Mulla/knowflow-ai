const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth.routes");
const errorHandler = require("./middlewares/error.middleware");
const documentRoutes = require("./routes/document.routes");
const chatRouter = require("./routes/chat.routes");

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Health check API
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "KnowFlow AI backend is running!"
    });
});

// Authentication routes
app.use("/api/v1/auth", authRoutes);

// Document routes
app.use("/api/v1/documents", documentRoutes);

// Chat routes
app.use("/api/v1/chat", chatRouter);

// Error handling middleware
app.use(errorHandler);


module.exports = app;