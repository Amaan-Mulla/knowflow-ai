
const getPineconeIndex = require("./pinecone.service");

const deletePineconeChunks = async (documentId, uploadedBy) => {

    if (!documentId || !uploadedBy) {
        throw new Error("Document ID and user ID are required");
    }

    const index = await getPineconeIndex();

    const result = await index.documents.delete({
        filter: {
            $and: [
                {
                    documentId: {
                        $eq: String(documentId)
                    }
                },
                {
                    uploadedBy: {
                        $eq: String(uploadedBy)
                    }
                }
            ]
        }
    });

    return result;
};

module.exports = deletePineconeChunks;
