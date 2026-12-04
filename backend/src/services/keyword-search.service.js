const Chunk = require("../models/chunk.model");

const searchChunksByKeyword = async (
    query,
    userId,
    documentId = null,
    limit = 15
) => {
    if (!userId) {
        throw new Error("User ID is required for document search");
    }

    if (typeof query !== "string") {
        throw new TypeError("Search query must be a string");
    }

    if (!Number.isInteger(limit) || limit < 1) {
        throw new RangeError("Search result limit must be a positive integer");
    }

    const searchQuery = query.trim();

    if (!searchQuery) {
        return [];
    }

    const filter = {
        $text: {
            $search: searchQuery
        },
        uploadedBy: userId
    };

    if (documentId !== null && documentId !== undefined) {
        filter.documentId = documentId;
    }

    const candidates = await Chunk.find(filter)
        .select({
            _id: 0,
            documentId: 1,
            uploadedBy: 1,
            pageNumber: 1,
            chunkIndex: 1,
            text: 1,
            textScore: { $meta: "textScore" }
        })
        .sort({ textScore: { $meta: "textScore" } })
        .limit(limit)
        .lean();

    candidates.forEach((chunk, index) => {
        console.log(
            "[RAG] retrieval_candidate",
            JSON.stringify({
                searchType: "keyword",
                originalRank: index + 1,
                pageNumber: chunk.pageNumber,
                chunkIndex: chunk.chunkIndex,
                textScore: chunk.textScore
            })
        );
    });

    return candidates;
};

module.exports = searchChunksByKeyword;
