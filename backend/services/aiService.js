const { GoogleGenerativeAI } = require("@google/generative-ai");
const {
    searchTemplates,
    initialize: initializeTemplates
} = require("./templateService");
const { renderPdf, generateLatex, convertToLatex, renderPdfFromLatex } = require("./latexService");
const { renderDocx } = require("./docxRenderService");

const fs = require("fs");
const path = require("path");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const historyFile = path.join(__dirname, "../chat_history.json");

const intentCache = new Map();
const INTENT_CACHE_TTL = 30 * 60 * 1000;

let templatesInitialized = false;

function getCachedIntent(message) {
    const key = message.toLowerCase().trim();
    const cached = intentCache.get(key);

    if (cached && Date.now() - cached.timestamp < INTENT_CACHE_TTL) {
        console.log(`Intent cache hit for: "${message.substring(0, 30)}..."`);
        return cached.intent;
    }

    return null;
}

function cacheIntent(message, intent) {
    const key = message.toLowerCase().trim();
    intentCache.set(key, {
        intent: intent,
        timestamp: Date.now()
    });

    if (intentCache.size > 200) {
        const oldestKey = intentCache.keys().next().value;
        intentCache.delete(oldestKey);
    }
}

/**
 * Ensure templates are initialized before use
 */
async function ensureTemplatesInitialized() {
    if (!templatesInitialized) {
        await initializeTemplates();
        templatesInitialized = true;
    }
}

function loadHistory() {
    if (fs.existsSync(historyFile)) {
        return JSON.parse(fs.readFileSync(historyFile, "utf8"));
    }
    return {};
}

function saveHistory(history) {
    fs.writeFileSync(historyFile, JSON.stringify(history, null, 2));
}

async function detectIntent(message) {
    // Check cache first
    const cachedIntent = getCachedIntent(message);
    if (cachedIntent) {
        return cachedIntent;
    }

    const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL
    });

    const prompt = `
Classify the user's message.

Return ONLY one word:

CHAT
DOCUMENT

Message:
${message}
`;

    const result = await model.generateContent(prompt);
    const text = await result.response.text();
    const intent = text.trim().toUpperCase();

    // Cache the result
    cacheIntent(message, intent);

    return intent;
}

async function chatResponse(message, userId) {
    const historyData = loadHistory();
    let history = historyData[userId] || [];

    const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL
    });

    const prompt = `
You are a helpful assistant.

Conversation history:
${history.map(h => `${h.role}: ${h.message}`).join("\n")}

User: ${message}
`;

    const result = await model.generateContent(prompt);
    const response = await result.response.text();

    history.push({ role: "User", message: message });
    history.push({ role: "Assistant", message: response });

    if (history.length > 20) {
        history = history.slice(-20);
    }

    historyData[userId] = history;
    saveHistory(historyData);

    return response;
}

/**
 * Select the best template from candidates using LLM
 * @param {Array} candidates - Array of template candidates with similarity scores
 * @param {string} query - User's original request
 * @returns {Object} - Selected template with reasoning
 */
async function selectTemplate(candidates, query) {
    if (candidates.length === 0) {
        throw new Error("No template candidates provided");
    }

    if (candidates.length === 1) {
        return {
            template: candidates[0].metadata,
            reasoning: "Only one template available",
            score: candidates[0].similarity,
        };
    }

    const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL
    });

    // Build template options for the prompt
    const templateOptions = candidates.map((c, i) => {
        const t = c.metadata;
        return `
Option ${i + 1}:
  ID: ${t.id}
  Title: ${t.title}
  Summary: ${t.summary}
  Doc Type: ${t.doc_type}
  Tags: ${(t.tags || []).join(", ")}
`;
    }).join("\n");

    const prompt = `
You are a legal document template selection assistant.

User's request:
${query}

Available templates:
${templateOptions}

Select the BEST template for this request. Consider:
1. How well the template matches the user's intent
2. The document type needed
3. Any relevant tags or keywords

Return your response as a JSON object:
{
  "selectedIndex": <0-based index>,
  "reasoning": "<why this template is best>"
}

Respond ONLY with valid JSON, no other text.
`;

    const result = await model.generateContent(prompt);
    const responseText = await result.response.text();

    try {
        // Extract JSON from response
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error("No JSON found in response");
        }

        const parsed = JSON.parse(jsonMatch[0]);

        const selectedIndex = parsed.selectedIndex;
        if (selectedIndex < 0 || selectedIndex >= candidates.length) {
            throw new Error("Invalid template index");
        }

        return {
            template: candidates[selectedIndex].metadata,
            reasoning: parsed.reasoning,
            score: candidates[selectedIndex].similarity,
        };
    } catch (error) {
        console.error("Error parsing template selection:", error.message);
        // Fallback to highest similarity
        return {
            template: candidates[0].metadata,
            reasoning: "Fallback: highest similarity score",
            score: candidates[0].similarity,
        };
    }
}

/**
 * Extract fields from user query based on template's field schema
 * @param {string} query - User's request
 * @param {Object} template - Selected template with fieldSchema
 * @returns {Promise<Object>} - Extracted fields
 */
async function extractFields(query, template) {
    const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL
    });

    // Build field descriptions
    const fieldDescriptions = (template.fields || template.fieldSchema || []).map(field => {
        return `${field.name} (${field.type}${field.required ? ", required" : ""}): ${field.description || "No description"}`;
    }).join("\n");

    const prompt = `
You are a legal document field extraction assistant.

User's request:
${query}

Template: ${template.title}
Required fields:
${fieldDescriptions}

Extract the values for each field from the user's request. 
If a field value is not provided in the request, use a reasonable placeholder or null.

Return your response as a JSON object with field names as keys.
Respond ONLY with valid JSON, no other text.
`;

    const result = await model.generateContent(prompt);
    const responseText = await result.response.text();

    try {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error("No JSON found in response");
        }

        return JSON.parse(jsonMatch[0]);
    } catch (error) {
        console.error("Error parsing extracted fields:", error.message);
        // Return empty object as fallback
        return {};
    }
}

/**
 * Generate a document using the template retrieval and rendering pipeline
 * @param {string} message - User's request
 * @returns {Promise<Object>} - Object with document buffer and metadata
 */
async function generateDocument(message) {
    // Ensure templates are initialized
    await ensureTemplatesInitialized();

    // Step 1: Search for relevant templates
    const searchResults = await searchTemplates(message, {}, 5);

    if (searchResults.length === 0) {
        throw new Error("No matching templates found");
    }

    // Step 2: Select the best template
    const selection = await selectTemplate(searchResults, message);
    const selectedTemplate = selection.template;

    console.log(`Selected template: ${selectedTemplate.id} - ${selectedTemplate.title}`);

    // Step 3: Extract fields from user query
    const fields = await extractFields(message, selectedTemplate);
    console.log("Extracted fields:", fields);

    // Step 4: Get DOCX template path and extract content
    const { extractTemplateText } = require("./templateService");
    const templatePath = require("path").join(__dirname, "../templates", selectedTemplate.file);
    const docxContent = await extractTemplateText(templatePath);
    console.log("Extracted DOCX content, converting to LaTeX...");

    // Step 5: Try to generate PDF (falls back to Puppeteer if pdflatex not available)
    let pdfBuffer = null;
    let pdfError = null;
    try {
        // Convert DOCX content to LaTeX using AI
        const latexSource = await convertToLatex(docxContent, fields);
        console.log("Generated LaTeX, compiling to PDF...");

        // Compile LaTeX to PDF (uses Puppeteer fallback)
        pdfBuffer = await renderPdfFromLatex(latexSource);
    } catch (error) {
        console.error("PDF generation failed:", error.message);
        pdfError = error.message;
    }

    // Step 6: Always generate DOCX as fallback/alternative
    let docxBuffer = null;
    try {
        docxBuffer = renderDocx(templatePath, fields);
        console.log("Generated DOCX successfully");
    } catch (error) {
        console.error("DOCX generation failed:", error.message);
    }

    // Return both formats
    return {
        pdf: pdfBuffer,
        docx: docxBuffer,
        pdfError: pdfError,
        template: {
            id: selectedTemplate.id,
            title: selectedTemplate.title,
            file: selectedTemplate.file,
        },
        fields: fields,
        selectionReasoning: selection.reasoning,
    };
}

module.exports = {
    detectIntent,
    chatResponse,
    generateDocument,
    initialize: ensureTemplatesInitialized,
};
