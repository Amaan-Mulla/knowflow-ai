const getPineconeIndex = async () => {

    // 1. Check API key
    if (!process.env.PINECONE_API_KEY) {
        throw new Error("Pinecone API key is missing");
    }

    // 2. Import Pinecone SDK
    const { Pinecone } = await import("@pinecone-database/pinecone");

    // 3. Initialize Pinecone client
    const pc = new Pinecone({
        apiKey: process.env.PINECONE_API_KEY
    });

    // 4. Connect to our existing index
    const index = pc.index({
        name: process.env.PINECONE_INDEX_NAME
    });

    return index;
};

module.exports = getPineconeIndex;