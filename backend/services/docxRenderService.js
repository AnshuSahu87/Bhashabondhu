/**
 * DOCX Rendering Service
 * Uses docxtemplater + pizzip to fill {{field}} placeholders in .docx templates
 * while preserving formatting.
 */

const Docxtemplater = require("docxtemplater");
const PizZip = require("pizzip");
const fs = require("fs");
const path = require("path");

/**
 * Render a DOCX template with the provided fields.
 * @param {string} templatePath - Path to the .docx template file
 * @param {Object} fields - Object with field names and values to fill
 * @returns {Buffer} - Rendered DOCX as a Buffer
 * @throws {Error} - If template file not found or rendering fails
 */
function renderDocx(templatePath, fields) {
    // Resolve relative paths from project root
    let fullPath = templatePath;
    if (!path.isAbsolute(templatePath)) {
        fullPath = path.join(__dirname, "..", templatePath);
    }

    // Check if template exists
    if (!fs.existsSync(fullPath)) {
        throw new Error(`Template not found: ${fullPath}`);
    }

    // Read the template file
    const content = fs.readFileSync(fullPath, "binary");

    // Initialize PizZip with the template content
    const zip = new PizZip(content);

    // Initialize Docxtemplater with the zip
    const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
    });

    // Render the document with the provided fields
    doc.render(fields);

    // Generate the output as a buffer
    const output = doc.getZip().generate({
        type: "nodebuffer",
        compression: "DEFLATE",
    });

    return output;
}

/**
 * Render a DOCX template and save to a file.
 * @param {string} templatePath - Path to the .docx template file
 * @param {Object} fields - Object with field names and values to fill
 * @param {string} outputPath - Path where the rendered DOCX should be saved
 * @returns {string} - Path to the saved file
 */
function renderDocxToFile(templatePath, fields, outputPath) {
    const buffer = renderDocx(templatePath, fields);
    
    let fullOutputPath = outputPath;
    if (!path.isAbsolute(outputPath)) {
        fullOutputPath = path.join(__dirname, "..", outputPath);
    }

    // Ensure directory exists
    const dir = path.dirname(fullOutputPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullOutputPath, buffer);
    return fullOutputPath;
}

/**
 * Get list of placeholders from a template (for debugging/documentation).
 * Note: This is a best-effort extraction and may not capture all placeholders.
 * @param {string} templatePath - Path to the .docx template file
 * @returns {string[]} - Array of placeholder names found
 */
function getPlaceholders(templatePath) {
    let fullPath = templatePath;
    if (!path.isAbsolute(templatePath)) {
        fullPath = path.join(__dirname, "..", templatePath);
    }

    if (!fs.existsSync(fullPath)) {
        throw new Error(`Template not found: ${fullPath}`);
    }

    const content = fs.readFileSync(fullPath, "binary");
    const zip = new PizZip(content);
    
    // Extract text content from all files in the zip
    const textContent = [];
    zip.forEach((relativePath, zipEntry) => {
        if (relativePath.endsWith(".xml")) {
            const xml = zipEntry.asText();
            // Extract text between tags
            const matches = xml.match(/<[^>]*>([^<]*)<\/[^>]*>/g);
            if (matches) {
                matches.forEach(match => {
                    const text = match.replace(/<[^>]*>/g, "").trim();
                    if (text) textContent.push(text);
                });
            }
        }
    });

    // Find patterns like {{field_name}}
    const placeholderRegex = /\{\{([^}]+)\}\}/g;
    const placeholders = new Set();
    
    textContent.forEach(text => {
        let match;
        while ((match = placeholderRegex.exec(text)) !== null) {
            placeholders.add(match[1].trim());
        }
    });

    return Array.from(placeholders);
}

module.exports = {
    renderDocx,
    renderDocxToFile,
    getPlaceholders,
};
