const assert = require("node:assert/strict");
const Module = require("node:module");

let generatedAnswer = "";
let retrievedChunks = [];
let documents = [];
const originalLoad = Module._load;
const originalLog = console.log;

console.log = () => {};
Module._load = function(request, parent, isMain) {
    if (request === "@google/genai") {
        return {
            GoogleGenAI: class {
                constructor() {
                    this.models = {
                        generateContent: async () => ({
                            text: JSON.stringify({
                                answerable: true,
                                answer: generatedAnswer
                            })
                        })
                    };
                }
            },
            Type: {
                OBJECT: "OBJECT",
                BOOLEAN: "BOOLEAN",
                STRING: "STRING"
            }
        };
    }

    if (request === "./search.service") {
        return async () => retrievedChunks;
    }

    if (request === "./keyword-search.service") {
        return async () => [];
    }

    if (request === "./retrieval-merge.service") {
        return semanticResults => semanticResults;
    }

    if (request === "../models/chunk.model") {
        return {
            find: () => ({
                select() {
                    return this;
                },
                sort() {
                    return this;
                },
                lean: async () => []
            })
        };
    }

    if (request === "../models/document.model") {
        return {
            find: ({ _id }) => ({
                select() {
                    return this;
                },
                lean: async () => documents.filter(document =>
                    _id.$in.includes(document._id)
                )
            })
        };
    }

    return originalLoad.call(this, request, parent, isMain);
};

process.env.GEMINI_API_KEY = "citation-test-key";
process.env.RAG_MIN_SIMILARITY_SCORE = "0";
const generateAnswer = require("./rag.service");
Module._load = originalLoad;

const makeChunk = (documentId, pageNumber) => ({
    documentId,
    pageNumber,
    chunkIndex: 0,
    text: `Mock context for ${documentId} page ${pageNumber}`,
    uploadedBy: "test-user",
    _score: 0.9,
    fusionScore: 0.1
});

const makeDocument = (id, originalName) => ({
    _id: id,
    originalName
});

const getSourceKeys = sources =>
    sources
        .map(source => [source.documentId, source.pageNumber])
        .sort(([documentIdA, pageNumberA], [documentIdB, pageNumberB]) =>
            documentIdA.localeCompare(documentIdB) ||
            pageNumberA - pageNumberB
        );

const runCitationCase = async (answer, expectedSources, options = {}) => {
    generatedAnswer = answer;
    retrievedChunks = options.chunks || [
        makeChunk("doc-a", 16),
        makeChunk("doc-a", 17),
        makeChunk("doc-a", 18),
        makeChunk("doc-a", 19),
        makeChunk("doc-a", 20),
        makeChunk("doc-a", 21),
        makeChunk("doc-b", 19)
    ];
    documents = options.documents || [
        makeDocument("doc-a", "BLM - Unit 2.pdf"),
        makeDocument("doc-b", "Other.pdf")
    ];

    const result = await generateAnswer("Citation parser test", "test-user");
    assert.deepEqual(getSourceKeys(result.sources), expectedSources);
    assert.ok(result.sources.every(source =>
        Object.keys(source).sort().join(",") ===
        "documentId,fileName,pageNumber"
    ));
};

(async () => {
    await runCitationCase(
        "(BLM - Unit 2.pdf, page 19)",
        [["doc-a", 19]]
    );
    await runCitationCase(
        "(BME_REPORT (1).pdf, pages 5 and 6)",
        [["doc-a", 5], ["doc-a", 6]],
        {
            chunks: [
                makeChunk("doc-a", 5),
                makeChunk("doc-a", 6)
            ],
            documents: [
                makeDocument("doc-a", "BME_REPORT (1).pdf")
            ]
        }
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, pages 19, 20)",
        [["doc-a", 19], ["doc-a", 20]]
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, pages 16, 17, and 18)",
        [["doc-a", 16], ["doc-a", 17], ["doc-a", 18]]
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, pages 18 and 19)",
        [["doc-a", 18], ["doc-a", 19]]
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, pages 19 and 20)",
        [["doc-a", 19], ["doc-a", 20]]
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, pages 19-20)",
        [["doc-a", 19], ["doc-a", 20]]
    );
    await runCitationCase(
        "(Pages 19, 20)",
        [["doc-a", 19], ["doc-a", 20], ["doc-b", 19]]
    );
    await runCitationCase(
        "(Pages 19-20)",
        [["doc-a", 19], ["doc-a", 20], ["doc-b", 19]]
    );
    await runCitationCase(
        "(Page 19)",
        [["doc-a", 19], ["doc-b", 19]]
    );
    await runCitationCase(
        "(Page 19) (Pages 19, 20) (BLM - Unit 2.pdf, page 19)",
        [["doc-a", 19], ["doc-a", 20], ["doc-b", 19]]
    );
    await runCitationCase(
        "(BLM - Unit 2.pdf, page 19)",
        [["doc-a", 19], ["doc-c", 19]],
        {
            chunks: [
                makeChunk("doc-a", 19),
                makeChunk("doc-c", 19)
            ],
            documents: [
                makeDocument("doc-a", "BLM - Unit 2.pdf"),
                makeDocument("doc-c", "BLM - Unit 2.pdf")
            ]
        }
    );
    await runCitationCase(
        "(Not a matching file.pdf, page 19)",
        []
    );

    console.log = originalLog;
    console.log("Mocked RAG citation parser tests passed.");
})().catch(error => {
    console.log = originalLog;
    console.error(error);
    process.exitCode = 1;
});
