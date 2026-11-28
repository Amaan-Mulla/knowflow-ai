const MAX_RETRIES = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Gemini often includes retryDelay like "17s" inside the error message/JSON
const parseRetryDelayMs = (error) => {
    const message = typeof error?.message === "string" ? error.message : "";

    const match = message.match(/retryDelay["'\s:]*["']?([\d.]+)s/i);

    if (match) {
        return Math.ceil(parseFloat(match[1]) * 1000);
    }

    return null;
};

const isRateLimitError = (error) => {
    if (error?.status === 429) {
        return true;
    }

    const message = typeof error?.message === "string" ? error.message : "";

    return (
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED")
    );
};

const getRetryDelayMs = (error, attempt) => {
    const geminiDelay = parseRetryDelayMs(error);

    if (geminiDelay != null) {
        // Small buffer so we do not retry immediately at the limit window
        return geminiDelay + 250;
    }

    // Fallback exponential backoff: 2s, 4s, 8s, 16s, 32s (capped at 60s)
    return Math.min(2000 * Math.pow(2, attempt), 60000);
};

let aiClientPromise = null;

const getAiClient = async () => {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("Gemini API key is missing");
    }

    if (!aiClientPromise) {
        aiClientPromise = (async () => {
            const { GoogleGenAI } = await import("@google/genai");

            return new GoogleGenAI({
                apiKey: process.env.GEMINI_API_KEY
            });
        })();
    }

    return aiClientPromise;
};

const generateEmbedding = async (text) => {
    const ai = await getAiClient();

    let lastError;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await ai.models.embedContent({
                model: "gemini-embedding-2",
                contents: text,
                config: {
                    outputDimensionality: 768
                }
            });

            return response.embeddings[0].values;
        } catch (error) {
            lastError = error;

            const canRetry =
                isRateLimitError(error) && attempt < MAX_RETRIES;

            if (!canRetry) {
                throw error;
            }

            const delayMs = getRetryDelayMs(error, attempt);

            console.warn(
                `Gemini embedding rate-limited (attempt ${attempt + 1}/${MAX_RETRIES}). ` +
                `Waiting ${delayMs}ms before retry...`
            );

            await sleep(delayMs);
        }
    }

    // Should not reach here, but keep a clear failure path
    throw lastError || new Error("Failed to generate embedding");
};

module.exports = generateEmbedding;
