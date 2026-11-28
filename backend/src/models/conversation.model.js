
const mongoose = require("mongoose");

const messageSourceSchema = new mongoose.Schema(
    {
        documentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Document"
        },
        fileName: {
            type: String
        },
        pageNumber: {
            type: Number
        }
    },
    { _id: false }
);

const messageSchema = new mongoose.Schema(
    {
        role: {
            type: String,
            enum: ["user", "assistant"],
            required: true
        },
        content: {
            type: String,
            required: true
        },
        // Optional: present on assistant messages after RAG answers
        sources: {
            type: [messageSourceSchema],
            default: []
        }
    },
    { timestamps: true }
);

const conversationSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        title: {
            type: String,
            default: "New Conversation"
        },
        messages: [messageSchema]
    },
    { timestamps: true }
);

const Conversation = mongoose.model("Conversation", conversationSchema);

module.exports = Conversation;
