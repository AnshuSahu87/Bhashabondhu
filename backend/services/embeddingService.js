/**
 * Embedding Service
 * Generates embeddings for template summaries using Google Gemini
 */

const { GoogleGenerativeAI } = require("@google/generative-ai");

// Initialize Gemini client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Use a text embedding model
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-001";

/**
 * Generate an embedding vector for the given text using Gemini.
 * @param {string} text - The text to embed
 * @returns {Promise<number[]>} - Embedding vector as array of numbers
 */
async function generateEmbedding(text) {
    if (!text || text.trim().length === 0) {
        throw new Error("Text cannot be empty for embedding generation");
    }

    try {
        const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });

        // Use the embedContent method for generating embeddings
        const result = await model.embedContent(text);

        // Extract the embedding values
        const embedding = result.embedding;

        if (!embedding || !embedding.values) {
            throw new Error("Failed to generate embedding: no values returned");
        }

        return embedding.values;
    } catch (error) {
        console.error("Error generating embedding:", error.message);
        throw new Error(`Embedding generation failed: ${error.message}`);
    }
}

/**
 * Generate embeddings for multiple texts in batch.
 * @param {string[]} texts - Array of texts to embed
 * @returns {Promise<number[][]>} - Array of embedding vectors
 */
async function generateBatchEmbeddings(texts) {
    if (!texts || texts.length === 0) {
        return [];
    }

    const embeddings = await Promise.all(
        texts.map(text => generateEmbedding(text))
    );

    return embeddings;
}

/**
 * Compute cosine similarity between two embedding vectors.
 * @param {number[]} a - First embedding vector
 * @param {number[]} b - Second embedding vector
 * @returns {number} - Cosine similarity score (-1 to 1)
 */
function cosineSimilarity(a, b) {
    if (a.length !== b.length) {
        throw new Error("Vectors must have the same dimension");
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) {
        return 0;
    }

    return dotProduct / (normA * normB);
}

module.exports = {
    generateEmbedding,
    generateBatchEmbeddings,
    cosineSimilarity,
};
