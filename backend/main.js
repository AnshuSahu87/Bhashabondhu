const fs = require("fs");
const path = require("path");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

//Cache templates hole taratari hobe nale microservices ektu baje bepar hoye jabe
let cachedTemplates = null;

function readTemplates() {

    if (cachedTemplates) return cachedTemplates;

    const folder = path.join(__dirname, "templates");
    const files = fs.readdirSync(folder);

    let examples = "";

    files.forEach(file => {

        const content = fs.readFileSync(
            path.join(folder, file),
            "utf8"
        );

        examples += `
Example (${file}):

${content}

-------------------
`;
    });

    cachedTemplates = examples;

    return examples;
}

async function processUserMessage(message) {

    try {

        const model = genAI.getGenerativeModel({
            model: "gemini-flash-latest"
        });

        // STEP 1 → detect intent
        const intentPrompt = `
Classify the user's message.

Return ONLY one word:

CHAT
DOCUMENT

User message:
${message}
`;

        const intentResult = await model.generateContent(intentPrompt);
        let intent = await intentResult.response.text();

        intent = intent.trim().toUpperCase();

        // STEP 2 → Normal chat
        if (intent === "CHAT") {

            const chatPrompt = `
You are a helpful assistant.

User: ${message}
`;

            const chatResult = await model.generateContent(chatPrompt);

            return {
                type: "chat",
                response: await chatResult.response.text()
            };
        }

        // STEP 3 → Document generation

        const templates = readTemplates();

        const documentPrompt = `
You are a legal drafting assistant.

Below are example legal letters.

${templates}

Using the most relevant example style, generate a document based on the user's request.

User request:
${message}

Return only the final document.
`;

        const docResult = await model.generateContent(documentPrompt);

        return {
            type: "document",
            response: await docResult.response.text()
        };

    } catch (error) {

        console.error("AI Error:", error);

        return {
            type: "error",
            response: "Something went wrong while processing the request."
        };
    }
}

module.exports = { processUserMessage };