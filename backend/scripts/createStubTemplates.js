/**
 * Script to generate stub DOCX template files
 * Run with: node scripts/createStubTemplates.js
 */

const PizZip = require("pizzip");
const fs = require("fs");
const path = require("path");

const TEMPLATES_DIR = path.join(__dirname, "../templates");

// Ensure templates directory exists
if (!fs.existsSync(TEMPLATES_DIR)) {
    fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
}

/**
 * Create a minimal valid DOCX file with placeholders
 */
function createStubDocx(filename, title, placeholders) {
    // Minimal DOCX structure - XML content
    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    // Create document content with placeholders
    const placeholdersText = placeholders.map(p => `{{${p}}}`).join(" | ");
    
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading1"/>
      </w:pPr>
      <w:r>
        <w:t>${title}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:t>Template Fields: ${placeholdersText}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:t></w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`;

    const docPropsAppXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Template Generator</Application>
  <AppVersion>1.0</AppVersion>
</Properties>`;

    const docPropsCoreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${title}</dc:title>
  <dc:creator>Bhashabondhu</dc:creator>
  <cp:category>Template</cp:category>
</cp:coreProperties>`;

    // Create the zip file
    const zip = new PizZip();
    
    zip.file("[Content_Types].xml", contentTypesXml);
    zip.file("_rels/.rels", relsXml);
    zip.file("word/_rels/document.xml.rels", relsXml);
    zip.file("word/document.xml", documentXml);
    zip.file("docProps/app.xml", docPropsAppXml);
    zip.file("docProps/core.xml", docPropsCoreXml);

    // Generate the DOCX file
    const buffer = zip.generate({
        type: "nodebuffer",
        compression: "DEFLATE",
    });

    const filePath = path.join(TEMPLATES_DIR, filename);
    fs.writeFileSync(filePath, buffer);
    console.log(`Created: ${filePath}`);
}

// Define stub templates with their placeholders
const templates = [
    {
        filename: "demand_letter_1.docx",
        title: "Legal Demand Letter",
        placeholders: ["sender_name", "sender_address", "recipient_name", "recipient_address", "amount", "reason", "deadline_date", "date"]
    },
    {
        filename: "notice_generic.docx",
        title: "Generic Legal Notice",
        placeholders: ["notice_from", "notice_to", "subject", "content", "date", "signature"]
    },
    {
        filename: "lease_agreement_india.docx",
        title: "Residential Lease Agreement (India)",
        placeholders: ["landlord_name", "landlord_address", "tenant_name", "tenant_address", "property_address", "rent_amount", "security_deposit", "lease_start_date", "lease_end_date", "date"]
    },
    {
        filename: "power_of_attorney.docx",
        title: "Power of Attorney",
        placeholders: ["principal_name", "principal_address", "attorney_name", "attorney_address", "powers", "date"]
    }
];

// Generate all templates
console.log("Generating stub DOCX templates...");
templates.forEach(t => createStubDocx(t.filename, t.title, t.placeholders));
console.log("Done! All templates created.");
