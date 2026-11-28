
const generateEmbedding = require("./embedding.service");
const getPineconeIndex = require("./pinecone.service");

const searchSimilarChunks = async (question, userId, documentId = null) => {
    if (!userId) {
        throw new Error("User ID is required for document search");
    }

    // Generate embedding for the question
    const embeddingStartedAt = Date.now();
    const queryEmbedding = await generateEmbedding(question);
    console.log(
        `[TIMING] embedding_generation_ms=${Date.now() - embeddingStartedAt}`
    );

    const pineconeSearchStartedAt = Date.now();
    const index = await getPineconeIndex();

    // Always restrict search to the logged-in user's documents
    const filter = {
        uploadedBy: { $eq: userId }
    };

    // If a document ID is provided, restrict search to that PDF
    if (documentId) {
        filter.documentId = { $eq: String(documentId) };
    }

    const results = await index.documents.search({
        scoreBy: [
            {
                type: "dense_vector",
                fields: ["embedding"],
                values: queryEmbedding
            }
        ],
        filter,
        topK: 5,
        includeFields: [
            "text",
            "pageNumber",
            "documentId",
            "uploadedBy"
        ]
    });
    console.log(
        `[TIMING] pinecone_search_ms=${Date.now() - pineconeSearchStartedAt}`
    );

    return results.matches;
};

module.exports = searchSimilarChunks;
