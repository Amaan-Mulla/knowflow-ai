
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs/promises");

const Document = require("../models/document.model");

const processDocument = require("../services/process-document.service");
const deletePineconeChunks = require("../services/delete-pinecone.service");

const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");

// Upload and automatically process PDF
const uploadDocument = asyncHandler(async (req, res) => {

    // 1. Check whether a file was uploaded
    if (!req.file) {
        throw new ApiError(400, "Please upload a PDF file");
    }

    const file = req.file;

    // 2. Save document details in MongoDB
    let savedDocument;

    try {
        savedDocument = await Document.create({
            originalName: file.originalname,
            fileName: file.filename,
            filePath: file.path,
            fileSize: file.size,
            uploadedBy: req.user._id
        });

    } catch (error) {

        // Delete uploaded file if MongoDB saving fails
        await fs.unlink(file.path).catch(() => {});

        throw error;
    }

    // 3. Update status to processing
    savedDocument.status = "processing";
    await savedDocument.save();

    // 4. Process PDF automatically
    try {

        const processingResult = await processDocument(savedDocument);

        // 5. Update status to completed
        savedDocument.status = "completed";
        await savedDocument.save();

        return res.status(201).json(
            new ApiResponse(
                201,
                {
                    document: savedDocument,
                    processingResult
                },
                "Document uploaded and processed successfully"
            )
        );

    } catch (error) {

        // 6. Update status to failed
        savedDocument.status = "failed";
        await savedDocument.save();

        throw error;
    }
});


// Get all documents uploaded by logged-in user
const getAllDocuments = asyncHandler(async (req, res) => {

    const userId = req.user._id;

    const documents = await Document.find({
        uploadedBy: userId
    }).sort({ createdAt: -1 });

    return res.status(200).json(
        new ApiResponse(
            200,
            documents,
            "Documents fetched successfully"
        )
    );
});


// Get a specific document
const getDocumentById = asyncHandler(async (req, res) => {

    const { documentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
        throw new ApiError(400, "Invalid document ID");
    }

    const document = await Document.findOne({
        _id: documentId,
        uploadedBy: req.user._id
    });

    if (!document) {
        throw new ApiError(404, "Document not found");
    }

    return res.status(200).json(
        new ApiResponse(
            200,
            document,
            "Document fetched successfully"
        )
    );
});


// Stream the original PDF file for an owned document
const getDocumentFile = asyncHandler(async (req, res) => {

    const { documentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
        throw new ApiError(400, "Invalid document ID");
    }

    // Ownership check: only the uploader can view this PDF
    const document = await Document.findOne({
        _id: documentId,
        uploadedBy: req.user._id
    });

    if (!document) {
        throw new ApiError(404, "Document not found");
    }

    const absolutePath = path.resolve(document.filePath);

    try {
        await fs.access(absolutePath);
    } catch (error) {
        throw new ApiError(404, "PDF file not found on server");
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
        "Content-Disposition",
        `inline; filename="${String(document.originalName).replace(/"/g, "")}"`
    );

    await new Promise((resolve, reject) => {
        res.sendFile(absolutePath, (error) => {
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        });
    });
});


// Delete a specific document
const deleteDocument = asyncHandler(async (req, res) => {

    const { documentId } = req.params;
    const userId = req.user._id;

    // 1. Validate document ID
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
        throw new ApiError(400, "Invalid document ID");
    }

    // 2. Find document and verify ownership
    const document = await Document.findOne({
        _id: documentId,
        uploadedBy: userId
    });

    if (!document) {
        throw new ApiError(404, "Document not found");
    }

    // 3. Delete chunks from Pinecone
    await deletePineconeChunks(
        documentId,
        userId.toString()
    );

    // 4. Delete PDF from local storage
    try {
        await fs.unlink(document.filePath);

    } catch (error) {

        if (error.code !== "ENOENT") {
            throw error;
        }
    }

    // 5. Delete metadata from MongoDB
    await Document.deleteOne({
        _id: documentId,
        uploadedBy: userId
    });

    return res.status(200).json(
        new ApiResponse(
            200,
            {},
            "Document deleted successfully"
        )
    );
});


module.exports = {
    uploadDocument,
    getAllDocuments,
    getDocumentById,
    getDocumentFile,
    deleteDocument
};
