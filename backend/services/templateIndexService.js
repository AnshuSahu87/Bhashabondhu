/**
 * Template Index Service
 * FAISS index build/load/query using in-memory embeddings with cosine similarity
 * Fallback to simple embedding-based in-memory index
 */

const fs = require("fs");
const path = require("path");
const { generateEmbedding, cosineSimilarity } = require("./embeddingService");

const CACHE_FILE = path.join(__dirname, "../faiss_index", "embeddings_cache.json");

// In-memory storage for embeddings and metadata
let indexData = {
    embeddings: [],      // Array of embedding vectors
    templates: [],       // Array of template metadata
    isBuilt: false,
};

// Cache for query embeddings to reduce API calls
const queryCache = new Map();
const QUERY_CACHE_TTL = 15 * 60 * 1000; // 15 minutes TTL

/**
 * Save embeddings cache to file for persistence across restarts
 */
function saveEmbeddingsCache() {
    try {
        const cacheDir = path.dirname(CACHE_FILE);
        if (!fs.existsSync(cacheDir)) {
            fs.mkdirSync(cacheDir, { recursive: true });
        }

        const cacheData = {
            embeddings: indexData.embeddings,
            templates: indexData.templates,
            builtAt: indexData.builtAt,
            savedAt: new Date().toISOString()
        };

        fs.writeFileSync(CACHE_FILE, JSON.stringify(cacheData, null, 2));
        console.log("Embeddings cache saved to file");
    } catch (error) {
        console.error("Error saving embeddings cache:", error.message);
    }
}

/**
 * Load embeddings cache from file if available and still valid
 * @param {Array} currentTemplates - Current templates to validate cache against
 * @returns {boolean} - Whether cache was loaded successfully
 */
function loadEmbeddingsCache(currentTemplates) {
    try {
        if (!fs.existsSync(CACHE_FILE)) {
            console.log("No embeddings cache file found");
            return false;
        }

        const cacheData = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));

        // Validate that cache matches current templates
        if (!cacheData.embeddings || !cacheData.templates) {
            console.log("Invalid cache file structure");
            return false;
        }

        // Check if template IDs match (simple validation)
        const cachedIds = new Set(cacheData.templates.map(t => t.id));
        const currentIds = new Set(currentTemplates.map(t => t.id));

        // If IDs don't match, cache is stale
        if (cachedIds.size !== currentIds.size ||
            [...cachedIds].some(id => !currentIds.has(id))) {
            console.log("Template cache is stale (templates changed), rebuilding...");
            return false;
        }

        // Restore index data from cache
        indexData = {
            embeddings: cacheData.embeddings,
            templates: cacheData.templates,
            isBuilt: true,
            builtAt: cacheData.builtAt
        };

        console.log(`Loaded ${indexData.embeddings.length} cached embeddings from file`);
        return true;
    } catch (error) {
        console.error("Error loading embeddings cache:", error.message);
        return false;
    }
}

/**
 * Get cached query embedding if still valid
 * @param {string} query - The query text
 * @returns {number[]|null} - Cached embedding or null
 */
function getCachedQueryEmbedding(query) {
    const key = query.toLowerCase().trim();
    const cached = queryCache.get(key);

    if (cached && Date.now() - cached.timestamp < QUERY_CACHE_TTL) {
        console.log(`Cache hit for query: "${query.substring(0, 30)}..."`);
        return cached.embedding;
    }

    return null;
}

/**
 * Cache a query embedding
 * @param {string} query - The query text
 * @param {number[]} embedding - The embedding vector
 */
function cacheQueryEmbedding(query, embedding) {
    const key = query.toLowerCase().trim();
    queryCache.set(key, {
        embedding: embedding,
        timestamp: Date.now()
    });

    // Limit cache size to prevent memory issues
    if (queryCache.size > 100) {
        const oldestKey = queryCache.keys().next().value;
        queryCache.delete(oldestKey);
    }
}

/**
 * Build the in-memory index from template metadata.
 * Uses cached embeddings if available and valid.
 * @param {Array} templates - Array of template objects with id, summary, title, etc.
 * @returns {Promise<Object>} - Index build result
 */
async function buildIndex(templates) {
    console.log(`Building index for ${templates.length} templates...`);

    // Try to load from cache first
    if (loadEmbeddingsCache(templates)) {
        return {
            success: true,
            templateCount: indexData.embeddings.length,
            builtAt: indexData.builtAt,
            fromCache: true
        };
    }

    // Cache not available, generate embeddings
    const embeddings = [];

    for (const template of templates) {
        // Create searchable text from template metadata
        const searchableText = `${template.title} ${template.summary} ${template.tags?.join(" ") || ""} ${template.doc_type || ""}`;

        try {
            const embedding = await generateEmbedding(searchableText);
            embeddings.push({
                templateId: template.id,
                embedding: embedding,
                metadata: template,
            });
        } catch (error) {
            console.error(`Failed to generate embedding for template ${template.id}:`, error.message);
            // Continue with other templates
        }
    }

    // Store in memory
    indexData = {
        embeddings: embeddings,
        templates: templates,
        isBuilt: true,
        builtAt: new Date().toISOString(),
    };

    // Save to cache file for future use
    saveEmbeddingsCache();

    console.log(`Index built successfully with ${embeddings.length} templates`);

    return {
        success: true,
        templateCount: embeddings.length,
        builtAt: indexData.builtAt,
        fromCache: false
    };
}

/**
 * Query the index to find similar templates.
 * @param {number[]} queryEmbedding - The query embedding vector
 * @param {number} k - Number of top results to return (default: 5)
 * @param {Object} filters - Optional metadata filters (doc_type, jurisdiction, language, tags)
 * @returns {Array} - Array of matching templates with similarity scores
 */
function queryIndex(queryEmbedding, k = 5, filters = {}) {
    if (!indexData.isBuilt) {
        console.warn("Index not built yet. Returning empty results.");
        return [];
    }

    if (!queryEmbedding || queryEmbedding.length === 0) {
        console.warn("No query embedding provided. Returning empty results.");
        return [];
    }

    // Calculate similarity scores for all templates
    const results = indexData.embeddings.map((item) => {
        const similarity = cosineSimilarity(queryEmbedding, item.embedding);

        return {
            templateId: item.templateId,
            similarity: similarity,
            metadata: item.metadata,
        };
    });

    // Apply filters if provided
    let filteredResults = results;

    if (filters) {
        filteredResults = results.filter((item) => {
            const meta = item.metadata;

            // Filter by doc_type
            if (filters.doc_type && meta.doc_type !== filters.doc_type) {
                return false;
            }

            // Filter by jurisdiction
            if (filters.jurisdiction && meta.jurisdiction !== filters.jurisdiction) {
                return false;
            }

            // Filter by language
            if (filters.language && meta.language !== filters.language) {
                return false;
            }

            // Filter by tags (any match)
            if (filters.tags && filters.tags.length > 0) {
                const templateTags = meta.tags || [];
                const hasTag = filters.tags.some((tag) => templateTags.includes(tag));
                if (!hasTag) {
                    return false;
                }
            }

            return true;
        });
    }

    // Sort by similarity (descending) and take top k
    filteredResults.sort((a, b) => b.similarity - a.similarity);

    return filteredResults.slice(0, k);
}

/**
 * Get the index status.
 * @returns {Object} - Index status information
 */
function getIndexStatus() {
    return {
        isBuilt: indexData.isBuilt,
        templateCount: indexData.templates.length,
        builtAt: indexData.builtAt || null,
    };
}

/**
 * Clear the in-memory index.
 */
function clearIndex() {
    indexData = {
        embeddings: [],
        templates: [],
        isBuilt: false,
    };
    console.log("Index cleared");
}

/**
 * Get a template by ID from the index.
 * @param {string} templateId - The template ID to find
 * @returns {Object|null} - Template metadata or null if not found
 */
function getTemplateById(templateId) {
    if (!indexData.isBuilt) {
        return null;
    }

    const item = indexData.embeddings.find((e) => e.templateId === templateId);
    return item ? item.metadata : null;
}

module.exports = {
    buildIndex,
    queryIndex,
    getIndexStatus,
    clearIndex,
    getTemplateById,
    getCachedQueryEmbedding,
    cacheQueryEmbedding,
};
