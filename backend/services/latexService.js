const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const TEMP_DIR = path.join(__dirname, '../temp');

function ensureTempDir() {
    if (!fs.existsSync(TEMP_DIR)) {
        fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
}

function escapeLatex(text) {
    if (typeof text !== 'string') return text;
    return text
        .replace(/\\/g, '\\textbackslash{}')
        .replace(/[&%$#_{}]/g, '\\$&')
        .replace(/~/g, '\\textasciitilde{}')
        .replace(/\^/g, '\\textasciicircum{}');
}

function formatAddress(address) {
    if (!address) return '';
    const lines = address.split('\n').map(l => escapeLatex(l.trim())).join('\\\\');
    return lines;
}

function generateLatex(template, fields) {
    let latex = template.latexTemplate || '';

    for (const [key, value] of Object.entries(fields)) {
        const placeholder = new RegExp(`\\\\{${key}\\\\}`, 'g');
        let escapedValue = escapeLatex(value || '');

        if (key.includes('address') || key.includes('Address')) {
            escapedValue = formatAddress(value || '');
        } else if (key.includes('date') || key === 'date') {
            escapedValue = escapedValue;
        } else if (key.includes('amount') || key.includes('Amount')) {
            escapedValue = `₹${value}`;
        }

        latex = latex.replace(placeholder, escapedValue);
    }

    latex = latex.replace(/\\{[^}]+\}/g, '');

    return latex;
}

/**
 * Compile LaTeX to PDF
 * @param {string} latexSource - LaTeX source code
 * @returns {Promise<Buffer>} PDF buffer
 */
async function compileLatexToPdf(latexSource) {
    // First try pdflatex
    try {
        return compileLatexWithPdflatex(latexSource);
    } catch (error) {
        console.log("pdflatex not available, trying Puppeteer...");
        // Fallback to Puppeteer
        return await compileLatexWithPuppeteer(latexSource);
    }
}

/**
 * Compile LaTeX using pdflatex
 */
function compileLatexWithPdflatex(latexSource) {
    ensureTempDir();

    const texFile = path.join(TEMP_DIR, `document_${Date.now()}.tex`);
    const pdfFile = path.join(TEMP_DIR, `document_${Date.now()}.pdf`);

    try {
        // Write LaTeX source
        fs.writeFileSync(texFile, latexSource, 'utf8');

        // Run twice for proper cross-references
        for (let i = 0; i < 2; i++) {
            try {
                execSync(`pdflatex -interaction=nonstopmode -output-directory="${TEMP_DIR}" "${texFile}"`, {
                    stdio: 'pipe',
                    timeout: 30000
                });
            } catch (e) {
                if (i === 1) throw e;
            }
        }

        if (!fs.existsSync(pdfFile)) {
            throw new Error('PDF compilation failed');
        }

        const pdfBuffer = fs.readFileSync(pdfFile);
        return pdfBuffer;

    } finally {
        cleanupTempFiles(texFile, pdfFile);
    }
}

/**
 * Compile LaTeX to PDF using Puppeteer (browser-based)
 * Converts LaTeX to HTML first, then renders to PDF
 */
async function compileLatexWithPuppeteer(latexSource) {
    const puppeteer = require('puppeteer');

    // Convert basic LaTeX to HTML for rendering
    const htmlContent = latexToHtml(latexSource);

    const browser = await puppeteer.launch({
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    try {
        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

        const pdfBuffer = await page.pdf({
            format: 'A4',
            margin: {
                top: '1in',
                bottom: '1in',
                left: '1in',
                right: '1in'
            },
            printBackground: true
        });

        return pdfBuffer;
    } finally {
        await browser.close();
    }
}

/**
 * Convert LaTeX to HTML with proper formatting
 */
function latexToHtml(latex) {
    let html = latex;

    // Remove document structure commands
    html = html.replace(/\\documentclass\[[^\]]*\]\{[^}]*\}/g, '');
    html = html.replace(/\\usepackage\[[^\]]*\]\{[^}]*\}/g, '');
    html = html.replace(/\\usepackage\{[^}]*\}/g, '');
    html = html.replace(/\\address\{([^}]*)\}/g, '<p style="margin-bottom: 20px;">$1</p>');
    html = html.replace(/\\begin\{document\}/g, '');
    html = html.replace(/\\end\{document\}/g, '');
    html = html.replace(/\\begin\{letter\}\{[^}]*\}/g, '');
    html = html.replace(/\\end\{letter\}/g, '');

    // Handle text formatting
    html = html.replace(/\\textbf\{([^}]+)\}/g, '<strong>$1</strong>');
    html = html.replace(/\\textit\{([^}]+)\}/g, '<em>$1</em>');
    html = html.replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>');
    html = html.replace(/\\textbackslash\{\}/g, '\\');
    html = html.replace(/\\textasciitilde\{\}/g, '~');
    html = html.replace(/\\textasciicircum\{\}/g, '^');

    // Handle text alignment
    html = html.replace(/\\begin\{center\}([\s\S]*?)\\end\{center\}/g, '<div style="text-align: center;">$1</div>');
    html = html.replace(/\\begin\{flushright\}([\s\S]*?)\\end\{flushright\}/g, '<div style="text-align: right;">$1</div>');
    html = html.replace(/\\begin\{flushleft\}([\s\S]*?)\\end\{flushleft\}/g, '<div style="text-align: left;">$1</div>');

    // Handle size commands
    html = html.replace(/\\large\s+/g, '<span style="font-size: 1.2em;">');
    html = html.replace(/\\Large\s+/g, '<span style="font-size: 1.44em;">');
    html = html.replace(/\\LARGE\s+/g, '<span style="font-size: 1.73em;">');
    html = html.replace(/\\huge\s+/g, '<span style="font-size: 2.07em;">');
    html = html.replace(/\\Huge\s+/g, '<span style="font-size: 2.49em;">');
    html = html.replace(/\\small\s+/g, '<span style="font-size: 0.9em;">');
    html = html.replace(/\\tiny\s+/g, '<span style="font-size: 0.5em;">');

    // Handle horizontal rules
    html = html.replace(/\\rule\{[^}]+\}\{[^}]+\}/g, '<hr style="border: none; border-bottom: 2px solid black; margin: 5px 0;">');

    // Handle spacing
    html = html.replace(/\\vspace\{[^}]+\}/g, '<br>');
    html = html.replace(/\\hspace\{[^}]+\}/g, '&nbsp;');
    html = html.replace(/\\par\b/g, '</p><p>');
    html = html.replace(/\\noindent\s*/g, '');
    html = html.replace(/\\\\\s*/g, '<br>');

    // Handle signatures
    html = html.replace(/\\signature\{([^}]+)\}/g, '<p style="margin-top: 40px;">$1</p>');
    html = html.replace(/\\closing\{([^}]+)\}/g, '<p>$1</p>');

    // Remove any remaining backslash commands
    html = html.replace(/\\[a-zA-Z]+\s*/g, '');
    html = html.replace(/\\[^a-zA-Z]/g, '');

    // Clean up escaped characters
    html = html.replace(/\\\{/g, '{');
    html = html.replace(/\\\}/g, '}');

    // Replace escaped spaces and other entities back
    html = html.replace(/&amp;/g, '&');
    html = html.replace(/&lt;/g, '<');
    html = html.replace(/&gt;/g, '>');

    return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body {
            font-family: 'Times New Roman', Times, serif;
            font-size: 12pt;
            line-height: 1.5;
            margin: 1in;
            color: #000;
        }
        .letter {
            max-width: 8.5in;
            margin: 0 auto;
            white-space: pre-wrap;
            word-wrap: break-word;
        }
        p {
            margin: 0.5em 0;
        }
        hr {
            border: none;
            border-bottom: 2px solid black;
            margin: 5px 0;
        }
        strong {
            font-weight: bold;
        }
        em {
            font-style: italic;
        }
        u {
            text-decoration: underline;
        }
    </style>
</head>
<body>
    <div class="letter">
${html}
    </div>
</body>
</html>
    `;
}

/**
 * Cleanup temporary files
 */
function cleanupTempFiles(texFile, pdfFile) {
    try {
        const baseName = path.basename(texFile, '.tex');
        const auxFile = path.join(TEMP_DIR, `${baseName}.aux`);
        const logFile = path.join(TEMP_DIR, `${baseName}.log`);

        if (fs.existsSync(texFile)) fs.unlinkSync(texFile);
        if (fs.existsSync(auxFile)) fs.unlinkSync(auxFile);
        if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
        if (fs.existsSync(pdfFile)) fs.unlinkSync(pdfFile);
    } catch (e) {
        console.error('Cleanup error:', e);
    }
}

/**
 * Main function: generate PDF from template and fields
 * @param {Object} template - Template with latexTemplate field
 * @param {Object} fields - Extracted field values
 * @returns {Promise<Buffer>} PDF buffer
 */
async function renderPdf(template, fields) {
    const latexSource = generateLatex(template, fields);
    return await compileLatexToPdf(latexSource);
}

/**
 * Convert DOCX text content to LaTeX using AI, then fill in fields
 * @param {string} docxText - Raw text extracted from DOCX template
 * @param {Object} fields - Extracted field values
 * @returns {Promise<string>} Generated LaTeX source
 */
async function convertToLatex(docxText, fields) {
    const { GoogleGenerativeAI } = require("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

    const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_MODEL
    });

    // Build field descriptions for the prompt
    const fieldInfo = Object.entries(fields)
        .map(([key, value]) => `${key}: ${value}`)
        .join("\n");

    const prompt = `
You are a legal document LaTeX converter. Convert the following document text to proper LaTeX format.

IMPORTANT: Replace placeholders with the actual values provided below.

Field values to insert:
${fieldInfo}

Original document text:
${docxText}

Requirements:
1. Use \\documentclass[12pt]{letter}
2. Use geometry package for margins
3. Use Times New Roman or similar serif font
4. Format addresses properly with \\address{}
5. Use \\signature{} for sender name
6. Keep all the original content and formatting
7. Replace any [PLACEHOLDER] or similar patterns with actual field values
8. Return ONLY the LaTeX source code, no explanations
`;

    const result = await model.generateContent(prompt);
    const latexSource = await result.response.text();

    // Clean up the response - remove any markdown code blocks
    return latexSource.replace(/```latex|```/g, "").trim();
}

/**
 * Render LaTeX source string directly to PDF
 * @param {string} latexSource - LaTeX source code
 * @returns {Buffer} PDF buffer
 */
async function renderPdfFromLatex(latexSource) {
    return await compileLatexToPdf(latexSource);
}

/**
 * Check if pdflatex is available on the system
 * @returns {boolean}
 */
function isLatexAvailable() {
    try {
        execSync('pdflatex --version', { stdio: 'pipe' });
        return true;
    } catch (e) {
        return false;
    }
}

module.exports = {
    escapeLatex,
    formatAddress,
    generateLatex,
    compileLatexToPdf,
    renderPdf,
    renderPdfFromLatex,
    convertToLatex,
    isLatexAvailable
};
