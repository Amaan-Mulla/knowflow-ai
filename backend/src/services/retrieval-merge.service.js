const RRF_K = 60;
const DEFAULT_RESULT_LIMIT = 10;

const getChunkIndex = (chunk) => {
    if (Number.isInteger(chunk.chunkIndex)) {
        return chunk.chunkIndex;
    }

    // Semantic search omits chunkIndex, so recover it from the stored Pinecone ID.
    const idMatch = typeof chunk._id === "string"
        ? chunk._id.match(/^(.+)_([0-9]+)_([0-9]+)$/)
        : null;

    if (
        !idMatch ||
        idMatch[1] !== String(chunk.documentId) ||
        Number(idMatch[3]) !== chunk.pageNumber
    ) {
        throw new TypeError("Retrieval result is missing a valid chunkIndex");
    }

    return Number(idMatch[2]);
};

const normalizeChunk = (chunk) => {
    if (!chunk || typeof chunk !== "object") {
        throw new TypeError("Retrieval results must contain chunk objects");
    }

    const chunkIndex = getChunkIndex(chunk);

    if (
        chunk.documentId === null ||
        chunk.documentId === undefined ||
        chunk.uploadedBy === null ||
        chunk.uploadedBy === undefined ||
        !Number.isInteger(chunk.pageNumber) ||
        chunk.pageNumber < 1 ||
        !Number.isInteger(chunkIndex) ||
        chunkIndex < 0 ||
        typeof chunk.text !== "string"
    ) {
        throw new TypeError("Retrieval result is missing valid chunk fields");
    }

    return {
        text: chunk.text,
        documentId: chunk.documentId,
        pageNumber: chunk.pageNumber,
        uploadedBy: chunk.uploadedBy,
        chunkIndex
    };
};

const mergeRetrievalResults = (
    semanticResults,
    keywordResults,
    limit = DEFAULT_RESULT_LIMIT
) => {
    if (!Array.isArray(semanticResults) || !Array.isArray(keywordResults)) {
        throw new TypeError("Semantic and keyword results must be arrays");
    }

    if (!Number.isInteger(limit) || limit < 1) {
        throw new RangeError("Result limit must be a positive integer");
    }

    const merged = new Map();
    let insertionOrder = 0;

    const addResults = (results, seenInList) => {
        results.forEach((result, index) => {
            const chunk = normalizeChunk(result);
            const key = JSON.stringify([
                String(chunk.documentId),
                chunk.pageNumber,
                chunk.chunkIndex
            ]);

            let fusedChunk = merged.get(key);

            if (!fusedChunk) {
                fusedChunk = {
                    ...chunk,
                    fusionScore: 0,
                    insertionOrder
                };
                insertionOrder++;
                merged.set(key, fusedChunk);
            }

            if (!seenInList.has(key)) {
                fusedChunk.fusionScore += 1 / (RRF_K + index + 1);
                seenInList.add(key);
            }
        });
    };

    addResults(semanticResults, new Set());
    addResults(keywordResults, new Set());

    return Array.from(merged.values())
        .sort((a, b) =>
            b.fusionScore - a.fusionScore ||
            a.insertionOrder - b.insertionOrder
        )
        .slice(0, limit)
        .map(({ insertionOrder: _, ...chunk }) => chunk);
};

module.exports = mergeRetrievalResults;
