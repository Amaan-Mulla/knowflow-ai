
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
        topK: 10,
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

    const rawThreshold = process.env.RAG_MIN_SIMILARITY_SCORE;
    const parsedThreshold = Number(rawThreshold);
    const threshold =
        rawThreshold === undefined ||
        rawThreshold === "" ||
        Number.isNaN(parsedThreshold) ||
        parsedThreshold < 0 ||
        parsedThreshold > 1
            ? 0.5
            : parsedThreshold;

    results.matches.forEach((chunk, index) => {
        const idMatch = typeof chunk._id === "string"
            ? chunk._id.match(/^(.+)_([0-9]+)_([0-9]+)$/)
            : null;
        const chunkIndex =
            Number.isInteger(chunk.chunkIndex)
                ? chunk.chunkIndex
                : idMatch &&
                    idMatch[1] === String(chunk.documentId) &&
                    Number(idMatch[3]) === chunk.pageNumber
                    ? Number(idMatch[2])
                    : null;

        console.log(
            "[RAG] retrieval_candidate",
            JSON.stringify({
                searchType: "semantic",
                originalRank: index + 1,
                pageNumber: chunk.pageNumber,
                chunkIndex,
                _score: chunk._score === undefined ? null : chunk._score,
                threshold,
                passesThreshold:
                    typeof chunk._score === "number" &&
                    chunk._score >= threshold
            })
        );
    });

    return results.matches;
};

module.exports = searchSimilarChunks;
