
const express = require("express");
const router = express.Router();

const verifyJWT = require("../middlewares/auth.middleware");

const {
    askQuestion,
    getAllConversations,
    getConversationById,
    deleteConversation
} = require("../controllers/chat.controller");

// Ask a question
router.post("/ask", verifyJWT, askQuestion);

// Get all conversations
router.get("/conversations", verifyJWT, getAllConversations);

// Get a particular conversation
router.get("/conversations/:conversationId", verifyJWT, getConversationById);

// Delete a particular conversation (MongoDB chat history only)
router.delete("/conversations/:conversationId", verifyJWT, deleteConversation);

module.exports = router;
