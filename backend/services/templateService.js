/**
 * Template Service
 * Loads template registry, provides search and retrieval functionality
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mammoth = require("mammoth");
const { generateEmbedding } = require("./embeddingService");
const { buildIndex, queryIndex, getIndexStatus, getTemplateById: getTemplateFromIndex, getCachedQueryEmbedding, cacheQueryEmbedding } = require("./templateIndexService");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const TEMPLATES_FOLDER = path.join(__dirname, "../templates");
const INDEX_FILE = path.join(TEMPLATES_FOLDER, "index.json");

// Initialize Gemini client for AI-powered metadata generation
let geminiClient = null;
function getGeminiClient() {
    if (!geminiClient && process.env.GEMINI_API_KEY) {
        geminiClient = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    }
    return geminiClient;
}

// Cache for template registry
let registry = null;
let isInitialized = false;
let fileWatcher = null;

/**
 * Load the template registry from index.json
 * @param {boolean} forceReload - Force reload from disk
 * @returns {Promise<Object>} - The template registry
 */
async function loadRegistry(forceReload = false) {
    if (registry && !forceReload) {
        return registry;
    }

    if (!fs.existsSync(INDEX_FILE)) {
        console.warn(`Template registry not found: ${INDEX_FILE}`);
        registry = { version: 1, templates: [] };
        return registry;
    }

    try {
        const content = fs.readFileSync(INDEX_FILE, "utf8");
        registry = JSON.parse(content);
        return registry;
    } catch (error) {
        console.error("Error loading template registry:", error.message);
        registry = { version: 1, templates: [] };
        return registry;
    }
}

/**
 * Initialize the template service - load registry and build index
 * @returns {Promise<Object>} - Initialization result
 */
async function initialize() {
    if (isInitialized) {
        return getIndexStatus();
    }

    const reg = await loadRegistry();

    if (reg.templates && reg.templates.length > 0) {
        await buildIndex(reg.templates);
    }

    isInitialized = true;
    return getIndexStatus();
}

/**
 * Get a template by its ID
 * @param {string} id - Template ID
 * @returns {Object|null} - Template metadata or null if not found
 */
function getTemplateById(id) {
    return getTemplateFromIndex(id);
}

/**
 * Get the file path for a template
 * @param {string} id - Template ID
 * @returns {string} - Full path to the template file
 */
function getTemplatePath(id) {
    const template = getTemplateById(id);
    if (!template) {
        return null;
    }
    return path.join(TEMPLATES_FOLDER, template.file);
}

/**
 * List all templates with their metadata
 * @param {Object} filters - Optional filters (doc_type, jurisdiction, language, tags)
 * @returns {Array} - Array of template metadata
 */
async function listTemplates(filters = {}) {
    const reg = await loadRegistry();
    let templates = reg.templates || [];

    // Apply filters if provided
    if (filters.doc_type) {
        templates = templates.filter(t => t.doc_type === filters.doc_type);
    }
    if (filters.jurisdiction) {
        templates = templates.filter(t => t.jurisdiction === filters.jurisdiction);
    }
    if (filters.language) {
        templates = templates.filter(t => t.language === filters.language);
    }
    if (filters.tags && filters.tags.length > 0) {
        templates = templates.filter(t =>
            filters.tags.some(tag => (t.tags || []).includes(tag))
        );
    }

    return templates;
}

/**
 * Search templates using semantic similarity and optional filters
 * @param {string} query - Search query text
 * @param {Object} filters - Optional metadata filters
 * @param {number} k - Number of results to return (default: 5)
 * @returns {Promise<Array>} - Array of matching templates with similarity scores
 */
async function searchTemplates(query, filters = {}, k = 5) {
    // Ensure index is built
    if (!isInitialized) {
        await initialize();
    }

    // Try to get cached query embedding
    let queryEmbedding = getCachedQueryEmbedding(query);

    // If not cached, generate new embedding
    if (!queryEmbedding) {
        console.log(`Generating new embedding for query: "${query.substring(0, 30)}..."`);
        queryEmbedding = await generateEmbedding(query);
        // Cache the new embedding
        cacheQueryEmbedding(query, queryEmbedding);
    }

    // Query the index
    const results = queryIndex(queryEmbedding, k, filters);

    return results;
}

/**
 * Extract raw text content from a template file (for previews)
 * @param {string} templatePath - Path to the .docx template
 * @returns {Promise<string>} - Extracted text content
 */
async function extractTemplateText(templatePath) {
    if (!fs.existsSync(templatePath)) {
        throw new Error(`Template file not found: ${templatePath}`);
    }

    const result = await mammoth.extractRawText({ path: templatePath });
    return result.value;
}

/**
 * Rebuild the template index (useful after template updates)
 * @returns {Promise<Object>} - Rebuild result
 */
async function rebuildIndex() {
    const reg = await loadRegistry();
    const result = await buildIndex(reg.templates || []);
    return result;
}

/**
 * Sync registry with actual files - remove entries for deleted DOCX files
 * @returns {Promise<Object>} - Sync result
 */
async function syncRegistryWithFiles() {
    const reg = await loadRegistry();
    if (!reg.templates || reg.templates.length === 0) {
        return { removed: 0, templates: [] };
    }

    const validTemplates = [];
    const removedTemplates = [];

    for (const template of reg.templates) {
        const templatePath = path.join(TEMPLATES_FOLDER, template.file);
        if (fs.existsSync(templatePath)) {
            validTemplates.push(template);
        } else {
            removedTemplates.push(template);
            console.log(`Removing orphaned template: ${template.id} (file ${template.file} not found)`);
        }
    }

    if (removedTemplates.length > 0) {
        reg.templates = validTemplates;
        fs.writeFileSync(INDEX_FILE, JSON.stringify(reg, null, 2));
        console.log(`Removed ${removedTemplates.length} orphaned template(s) from index.json`);
    }

    return { removed: removedTemplates.length, removedTemplates };
}

/**
 * Discover new DOCX files that are not yet registered in index.json
 * @returns {Promise<Array<string>>} - Array of new DOCX file paths
 */
async function discoverNewTemplates() {
    const reg = await loadRegistry(true); // Force reload from disk
    const registeredFiles = new Set((reg.templates || []).map(t => t.file));

    // Get all DOCX files in templates folder
    const docxFiles = fs.readdirSync(TEMPLATES_FOLDER)
        .filter(f => f.endsWith('.docx') && !f.startsWith('~'));

    // Find files not yet registered
    const newFiles = docxFiles.filter(f => !registeredFiles.has(f));

    return newFiles.map(f => path.join(TEMPLATES_FOLDER, f));
}

/**
 * Generate metadata for a new template using AI
 * @param {string} templatePath - Path to the DOCX template
 * @param {string} content - Extracted text content
 * @returns {Promise<Object>} - Generated metadata
 */
async function generateTemplateMetadata(templatePath, content) {
    const genAI = getGeminiClient();
    const fileName = path.basename(templatePath, '.docx');
    const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || "gemini-2.0-flash" });

    // Truncate content if too long (limit to first 4000 chars for AI processing)
    const truncatedContent = content.substring(0, 4000);

    const prompt = `
You are a legal document analysis assistant. Analyze the following document template and generate metadata for it.

Document Content:
${truncatedContent}

Generate a JSON object with the following structure (respond ONLY with valid JSON):
{
  "id": "unique_id_from_filename",
  "title": "Descriptive title",
  "doc_type": "one of: demand_letter, lease_agreement, power_of_attorney, notice, contract, agreement, petition, affidavit",
  "jurisdiction": "IN",
  "language": "en",
  "tags": ["relevant", "tags", "array"],
  "summary": "2-3 sentence summary of what this document is for",
  "fieldSchema": [
    {
      "name": "field_name",
      "type": "string|number|date|money|boolean",
      "required": true|false,
      "description": "description of what this field represents"
    }
  ]
}

Make sure fieldSchema includes common fields found in legal documents like: party names, addresses, dates, amounts, descriptions, signatures, etc.
`;

    try {
        const result = await model.generateContent(prompt);
        const responseText = await result.response.text();

        // Extract JSON from response
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error("No JSON found in AI response");
        }

        const metadata = JSON.parse(jsonMatch[0]);

        // Ensure required fields
        metadata.file = path.basename(templatePath);
        if (!metadata.id) {
            metadata.id = fileName.toLowerCase().replace(/[^a-z0-9]/g, '_');
        }
        if (!metadata.fieldSchema) {
            metadata.fieldSchema = [];
        }

        console.log(`Generated metadata for: ${metadata.title}`);
        return metadata;

    } catch (error) {
        console.error("Error generating template metadata:", error.message);
        // Return default metadata if AI fails
        return {
            id: fileName.toLowerCase().replace(/[^a-z0-9]/g, '_'),
            file: path.basename(templatePath),
            title: fileName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
            doc_type: "other",
            jurisdiction: "IN",
            language: "en",
            tags: ["legal", "document"],
            summary: "Auto-discovered legal document template",
            fieldSchema: []
        };
    }
}

/**
 * Auto-discover and register new templates from the templates folder
 * This function scans for new DOCX files and adds them to index.json
 * @returns {Promise<Object>} - Discovery result with new templates added
 */
async function autoDiscoverAndRegister() {
    console.log("Starting auto-discovery of new templates...");

    try {
        // Discover new templates
        const newTemplatePaths = await discoverNewTemplates();

        if (newTemplatePaths.length === 0) {
            console.log("No new templates to discover");
            return { success: true, added: 0, templates: [] };
        }

        console.log(`Found ${newTemplatePaths.length} new template(s)`);
        const newTemplates = [];

        // Process templates in batches of 5 to avoid overwhelming the AI API
        const BATCH_SIZE = 5;
        for (let i = 0; i < newTemplatePaths.length; i += BATCH_SIZE) {
            const batch = newTemplatePaths.slice(i, i + BATCH_SIZE);
            console.log(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1}: templates ${i + 1}-${Math.min(i + BATCH_SIZE, newTemplatePaths.length)}`);

            for (const templatePath of batch) {
                console.log(`Processing: ${templatePath}`);

                try {
                    // Extract text content
                    const content = await extractTemplateText(templatePath);

                    // Generate metadata using AI
                    const metadata = await generateTemplateMetadata(templatePath, content);

                    newTemplates.push(metadata);
                    console.log(`✓ Registered: ${metadata.title} (${metadata.id})`);

                } catch (err) {
                    console.error(`✗ Failed to process ${templatePath}:`, err.message);
                }
            }

            // Small delay between batches to prevent API rate limiting
            if (i + BATCH_SIZE < newTemplatePaths.length) {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        if (newTemplates.length > 0) {
            // Load current registry
            const reg = await loadRegistry();
            if (!reg.templates) {
                reg.templates = [];
            }

            // Add new templates
            reg.templates.push(...newTemplates);

            // Save updated registry
            fs.writeFileSync(INDEX_FILE, JSON.stringify(reg, null, 2));
            console.log(`Added ${newTemplates.length} new template(s) to index.json`);

            // Rebuild index
            registry = null;
            await rebuildIndex();

            return {
                success: true,
                added: newTemplates.length,
                templates: newTemplates
            };
        }

        return { success: true, added: 0, templates: [] };

    } catch (error) {
        console.error("Auto-discovery error:", error.message);
        return { success: false, error: error.message, added: 0, templates: [] };
    }
}

/**
 * Start watching templates folder for changes
 * Automatically rebuilds index when templates are added/removed/modified
 * Includes auto-discovery for new templates
 */
function startFileWatcher() {
    if (fileWatcher) {
        console.log("File watcher already running");
        return;
    }

    try {
        const chokidar = require("chokidar");

        // Watch the templates directory directly
        fileWatcher = chokidar.watch(TEMPLATES_FOLDER, {
            ignored: [/(^|[\/\\])\../, /index\.json$/],  // Ignore hidden files and index.json
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: {
                stabilityThreshold: 2000,
                pollInterval: 100
            },
            depth: 1  // Only watch immediate directory
        });

        fileWatcher
            .on("add", (filePath) => {
                console.log(`Template file added: ${filePath}`);
                // If it's a DOCX file, trigger auto-discovery
                if (filePath.endsWith('.docx')) {
                    debouncedAutoDiscover();
                } else if (filePath.endsWith('.json') && filePath.includes('index.json')) {
                    debouncedRebuild();
                }
            })
            .on("unlink", (filePath) => {
                console.log(`Template file removed: ${filePath}`);
                // Sync registry to remove orphaned entries
                if (filePath.endsWith('.docx')) {
                    debouncedSyncRegistry();
                } else if (filePath.endsWith('.json') && filePath.includes('index.json')) {
                    debouncedRebuild();
                }
            })
            .on("change", (filePath) => {
                console.log(`Template file changed: ${filePath}`);
                if (filePath.endsWith('.docx')) {
                    debouncedRebuild();
                }
            })
            .on("error", (error) => {
                console.error("File watcher error:", error);
            });

        console.log("Template file watcher started");
    } catch (error) {
        console.warn("File watcher not available (chokidar not installed):", error.message);
        console.log("Use '/admin/templates/reindex' endpoint to manually rebuild index");
    }
}

// Debounce helper to prevent multiple rapid rebuilds
let rebuildTimeout = null;
function debouncedRebuild() {
    if (rebuildTimeout) {
        clearTimeout(rebuildTimeout);
    }
    rebuildTimeout = setTimeout(async () => {
        console.log("Auto-rebuilding template index...");
        registry = null; // Clear cache
        await rebuildIndex();
        console.log("Template index rebuilt successfully");
    }, 3000); // Wait 3 seconds after last change
}

// Debounce helper for auto-discovery
let autoDiscoverTimeout = null;
function debouncedAutoDiscover() {
    if (autoDiscoverTimeout) {
        clearTimeout(autoDiscoverTimeout);
    }
    autoDiscoverTimeout = setTimeout(async () => {
        console.log("Running auto-discovery for new templates...");
        const result = await autoDiscoverAndRegister();
        if (result.success && result.added > 0) {
            console.log(`✓ Auto-discovered and registered ${result.added} new template(s)`);
        } else if (result.success && result.added === 0) {
            console.log("No new templates to add");
        } else {
            console.error("✗ Auto-discovery failed:", result.error);
        }
    }, 3000); // Wait 3 seconds after file is added
}

// Debounce helper for syncing registry when files are deleted
let syncRegistryTimeout = null;
function debouncedSyncRegistry() {
    if (syncRegistryTimeout) {
        clearTimeout(syncRegistryTimeout);
    }
    syncRegistryTimeout = setTimeout(async () => {
        console.log("Syncing registry with files...");
        registry = null; // Clear cache
        const result = await syncRegistryWithFiles();
        if (result.removed > 0) {
            console.log(`✓ Removed ${result.removed} orphaned template(s) from index.json`);
            await rebuildIndex();
        }
    }, 3000); // Wait 3 seconds after file is removed
}

/**
 * Stop the file watcher
 */
function stopFileWatcher() {
    if (fileWatcher) {
        fileWatcher.close();
        fileWatcher = null;
        console.log("Template file watcher stopped");
    }
}

module.exports = {
    initialize,
    loadRegistry,
    getTemplateById,
    getTemplatePath,
    listTemplates,
    searchTemplates,
    extractTemplateText,
    rebuildIndex,
    getIndexStatus,
    startFileWatcher,
    stopFileWatcher,
    // New auto-discovery functions
    discoverNewTemplates,
    generateTemplateMetadata,
    autoDiscoverAndRegister,
    syncRegistryWithFiles,
};
