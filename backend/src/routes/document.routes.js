
const express = require("express");

const router = express.Router();

const verifyJWT = require("../middlewares/auth.middleware");
const upload = require("../middlewares/upload.middleware");

const {
    getAllDocuments,
    uploadDocument,
    getDocumentById,
    getDocumentFile,
    deleteDocument
} = require("../controllers/document.controller");

// Protected PDF upload route
router.post(
    "/upload",
    verifyJWT,
    upload.single("document"),
    uploadDocument
);

// Protected route: Get all documents
router.get("/all", verifyJWT, getAllDocuments);

// Protected route: Stream PDF file (must be before /:documentId)
router.get("/:documentId/file", verifyJWT, getDocumentFile);

// Protected route: Get document by ID
router.get("/:documentId", verifyJWT, getDocumentById);

// Protected route: Delete document
router.delete("/:documentId", verifyJWT, deleteDocument);

module.exports = router;
