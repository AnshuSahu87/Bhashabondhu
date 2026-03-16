require("dotenv").config();

const express = require("express");
const rateLimit = require("express-rate-limit");

const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: "Too many requests, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
});

const adminLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: { error: "Too many admin requests, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
});

const {
    detectIntent,
    chatResponse,
    generateDocument,
    initialize: initializeAI
} = require("./services/aiService");

const { initialize: initializeTemplates, startFileWatcher, rebuildIndex } = require("./services/templateService");

const app = express();

app.use(express.json());

async function startup() {
    try {
        console.log("Initializing template service...");
        await initializeTemplates();
        console.log("Template service initialized");

        startFileWatcher();

        await initializeAI();
        console.log("AI service ready");
    } catch (error) {
        console.error("Startup initialization error:", error.message);
    }
}

startup();

app.post("/chat", limiter, async (req, res) => {
    const { message, userId = "default" } = req.body || {};

    if (!message) {
        return res.status(400).json({ error: "Message is required" });
    }

    try {
        const intent = await detectIntent(message);

        if (intent === "DOCUMENT") {
            const result = await generateDocument(message);

            const safeTitle = result.template.title
                .replace(/[^a-zA-Z0-9]/g, "_")
                .toLowerCase();

            const timestamp = Date.now();

            const response = {
                success: true,
                template: result.template,
                files: {}
            };

            if (result.pdf) {
                response.files.pdf = {
                    filename: `${safeTitle}_${timestamp}.pdf`,
                    mimeType: "application/pdf",
                    data: result.pdf.toString('base64')
                };
            } else if (result.pdfError) {
                response.pdfError = result.pdfError;
            }

            if (result.docx) {
                response.files.docx = {
                    filename: `${safeTitle}_${timestamp}.docx`,
                    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    data: result.docx.toString('base64')
                };
            }

            if (!result.pdf && !result.docx) {
                return res.json({
                    error: "Document generation failed",
                    pdfError: result.pdfError,
                    extractedFields: result.fields,
                    template: result.template,
                    message: "Both PDF and DOCX generation failed. Check the extracted fields."
                });
            }

            return res.json(response);
        }

        const chat = await chatResponse(message);
        return res.json({
            type: "chat",
            response: chat,
        });
    } catch (error) {
        console.error("Error processing request:", error);
        res.status(500).json({
            error: error.message || "AI processing failed",
        });
    }
});

app.post("/download-pdf", limiter, async (req, res) => {
    const { message } = req.body || {};

    if (!message) {
        return res.status(400).json({ error: "Message is required" });
    }

    try {
        const result = await generateDocument(message);

        if (!result.pdf) {
            return res.status(400).json({ error: result.pdfError || "PDF generation failed" });
        }

        const safeTitle = result.template.title.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase();
        const filename = `${safeTitle}_${Date.now()}.pdf`;

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send(result.pdf);
    } catch (error) {
        console.error("Error generating PDF:", error);
        res.status(500).json({ error: error.message || "PDF generation failed" });
    }
});

app.post("/download-docx", limiter, async (req, res) => {
    const { message } = req.body || {};

    if (!message) {
        return res.status(400).json({ error: "Message is required" });
    }

    try {
        const result = await generateDocument(message);

        if (!result.docx) {
            return res.status(400).json({ error: "DOCX generation failed" });
        }

        const safeTitle = result.template.title.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase();
        const filename = `${safeTitle}_${Date.now()}.docx`;

        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send(result.docx);
    } catch (error) {
        console.error("Error generating DOCX:", error);
        res.status(500).json({ error: error.message || "DOCX generation failed" });
    }
});

// Admin endpoint to rebuild template index
app.post("/admin/templates/reindex", adminLimiter, async (req, res) => {
    try {
        const { rebuildIndex } = require("./services/templateService");
        const result = await rebuildIndex();
        res.json({
            success: true,
            message: "Template index rebuilt",
            ...result,
        });
    } catch (error) {
        console.error("Error rebuilding index:", error);
        res.status(500).json({
            error: "Failed to rebuild index",
        });
    }
});

// Admin endpoint to auto-discover new templates
app.post("/admin/templates/discover", adminLimiter, async (req, res) => {
    try {
        const { autoDiscoverAndRegister } = require("./services/templateService");
        const result = await autoDiscoverAndRegister();
        res.json({
            success: result.success,
            message: result.success
                ? `Discovered and registered ${result.added} new template(s)`
                : "Discovery failed",
            ...result,
        });
    } catch (error) {
        console.error("Error discovering templates:", error);
        res.status(500).json({
            error: "Failed to discover templates",
        });
    }
});

// Health check endpoint
app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

app.listen(process.env.PORT, () => {
    console.log(`Server running on http://localhost:${process.env.PORT}`);
});
