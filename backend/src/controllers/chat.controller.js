const Document = require("../models/document.model");

const mongoose = require("mongoose");
const generateAnswer = require("../services/rag.service");
const Conversation = require("../models/conversation.model");

const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");


const askQuestion = asyncHandler(async (req, res) => {
    const requestStartedAt = Date.now();

    const { question, conversationId, documentId } = req.body;
    if (!question || typeof question !== "string" || !question.trim()) {
        throw new ApiError(400, "Question is required");
    }

    const userId = req.user._id.toString();

    // Validate selected document ownership

    // Validate selected document ownership
    if (documentId) {
        if (!mongoose.Types.ObjectId.isValid(documentId)) {
            throw new ApiError(400, "Invalid document ID");
        }

        const documentValidationStartedAt = Date.now();
        const document = await Document.findOne({
            _id: documentId,
            uploadedBy: userId,
            status: "completed"
        });
        console.log(
            `[TIMING] mongodb_document_validation_ms=${Date.now() - documentValidationStartedAt}`
        );

        if (!document) {
            throw new ApiError(404, "Document not found or not accessible");
        }
    }




    let conversation;

    // Continue an existing conversation
    if (conversationId) {
        if (!mongoose.Types.ObjectId.isValid(conversationId)) {
            throw new ApiError(400, "Invalid conversation ID");
        }

        const conversationHistoryStartedAt = Date.now();

        try {
            conversation = await Conversation.findOne({
                _id: conversationId,
                user: userId
            });
        } finally {
            console.log(
                `[TIMING] conversation_history_ms=${Date.now() - conversationHistoryStartedAt}`
            );
        }

        if (!conversation) {
            throw new ApiError(404, "Conversation not found");
        }
    } else {
        console.log(
            "[TIMING] conversation_history_ms=0 skipped=true"
        );
    }

    // Get previous conversation history
    const conversationHistory = conversation
        ? conversation.messages.slice(-10).map(message => ({
            role: message.role,
            content: message.content
        }))
        : [];

    // Generate answer using RAG
    const result = await generateAnswer(
        question.trim(),
        userId,
        documentId || null,
        conversationHistory
    );

    const answer = result.answer;
    const sources = result.sources;
    // Create a new conversation if one doesn't exist
    if (!conversation) {
        conversation = new Conversation({
            user: userId,
            title: question.trim().slice(0, 50),
            messages: []
        });
    }

    // Save both messages (sources only on the assistant reply)
    conversation.messages.push(
        {
            role: "user",
            content: question.trim()
        },
        {
            role: "assistant",
            content: answer,
            sources: sources || []
        }
    );

    const messageSaveStartedAt = Date.now();

    await conversation.save();

    console.log(
        `[TIMING] mongodb_message_save_ms=${Date.now() - messageSaveStartedAt}`
    );
    console.log(
        `[TIMING] total_request_ms=${Date.now() - requestStartedAt}`
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                conversationId: conversation._id,
                question: question.trim(),
                answer,
                sources
            },
            "Answer generated and conversation saved successfully"
        )
    );
});




const getAllConversations = asyncHandler(async (req, res) => {
    const conversations = await Conversation.find({
        user: req.user._id
    })
        .select("title createdAt updatedAt")
        .sort({ updatedAt: -1 });

    return res.status(200).json(
        new ApiResponse(
            200,
            conversations,
            "Conversations fetched successfully"
        )
    );
});

const getConversationById = asyncHandler(async (req, res) => {
    const { conversationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
        throw new ApiError(400, "Invalid conversation ID");
    }

    const conversation = await Conversation.findOne({
        _id: conversationId,
        user: req.user._id
    });

    if (!conversation) {
        throw new ApiError(404, "Conversation not found");
    }

    return res.status(200).json(
        new ApiResponse(
            200,
            conversation,
            "Conversation fetched successfully"
        )
    );
});


// Delete one conversation owned by the logged-in user (chat history only)
const deleteConversation = asyncHandler(async (req, res) => {
    const { conversationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
        throw new ApiError(400, "Invalid conversation ID");
    }

    const deletedConversation = await Conversation.findOneAndDelete({
        _id: conversationId,
        user: req.user._id
    });

    if (!deletedConversation) {
        throw new ApiError(404, "Conversation not found");
    }

    return res.status(200).json(
        new ApiResponse(
            200,
            {},
            "Conversation deleted successfully"
        )
    );
});


module.exports = {
    askQuestion,
    getAllConversations,
    getConversationById,
    deleteConversation
};
