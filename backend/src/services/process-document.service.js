
const extractTextFromPDF = require("./pdf.service");
const chunkText = require("./chunk.service");
const generateEmbedding = require("./embedding.service");
const getPineconeIndex = require("./pinecone.service");
const deletePineconeChunks = require("./delete-pinecone.service");
const Chunk = require("../models/chunk.model");

// Free-tier gemini-embedding-2 limit is 100 requests/minute.
// ~700ms between calls keeps us safely under that (~85 req/min).
const EMBEDDING_DELAY_MS = 700;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const cleanupDocumentChunks = async (
    document,
    mongoInsertionAttempted,
    pineconeUpsertAttempted
) => {
    if (mongoInsertionAttempted) {
        try {
            await Chunk.deleteMany({
                documentId: document._id,
                uploadedBy: document.uploadedBy
            });
        } catch (cleanupError) {
            console.error(
                "[PROCESS] MongoDB chunk cleanup failed:",
                cleanupError.message
            );
        }
    }

    if (pineconeUpsertAttempted) {
        try {
            await deletePineconeChunks(
                document._id,
                document.uploadedBy.toString()
            );
        } catch (cleanupError) {
            console.error(
                "[PROCESS] Pinecone chunk cleanup failed:",
                cleanupError.message
            );
        }
    }
};

const processDocument = async (document) => {

    // 1. Extract text from PDF
    const pages = await extractTextFromPDF(document.filePath);

    if (!pages.length) {
        throw new Error("No text found in PDF");
    }

    // 2. Split extracted text into chunks
    const chunks = chunkText(pages);

    console.log(
        `[PROCESS] "${document.originalName}" — generated ${chunks.length} chunks`
    );

    if (!chunks.length) {
        throw new Error("No chunks generated from PDF");
    }

    // 3. Generate embeddings sequentially (no Promise.all)
    //    and prepare Pinecone records
    const pineconeDocuments = [];
    const mongoChunks = [];

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];

        // Throws on failure after retries — never skip a chunk silently
        const embedding = await generateEmbedding(chunk.text);

        pineconeDocuments.push({
            _id: `${document._id}_${chunk.chunkIndex}_${chunk.pageNumber}`,
            documentId: document._id.toString(),
            uploadedBy: document.uploadedBy.toString(),
            pageNumber: chunk.pageNumber,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text,
            embedding
        });

        mongoChunks.push({
            documentId: document._id,
            uploadedBy: document.uploadedBy,
            pageNumber: chunk.pageNumber,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text
        });

        // Delay between embedding requests to avoid free-tier 429s
        if (i < chunks.length - 1) {
            await sleep(EMBEDDING_DELAY_MS);
        }
    }

    // 4. Store all chunks in MongoDB, then in Pinecone
    let mongoInsertionAttempted = false;
    let pineconeUpsertAttempted = false;

    try {
        await Chunk.deleteMany({
            documentId: document._id,
            uploadedBy: document.uploadedBy
        });

        mongoInsertionAttempted = true;
        await Chunk.insertMany(mongoChunks);

        const index = await getPineconeIndex();

        pineconeUpsertAttempted = true;
        await index.documents.upsert({
            documents: pineconeDocuments
        });
    } catch (processingError) {
        await cleanupDocumentChunks(
            document,
            mongoInsertionAttempted,
            pineconeUpsertAttempted
        );
        throw processingError;
    }

    console.log(
        `[PROCESS] "${document.originalName}" processed successfully ` +
        `(${pages.length} pages, ${chunks.length} chunks)`
    );

    return {
        totalPages: pages.length,
        totalChunks: chunks.length
    };
};

module.exports = processDocument;
