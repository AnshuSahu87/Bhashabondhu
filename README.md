# Bhashabondhu - Intelligent Legal Document Generation System

## Executive Summary

Bhashabondhu is an advanced automated legal document generation system that leverages artificial intelligence to intelligently generate professional legal documents in multiple formats (PDF and DOCX). The system processes natural language requests, identifies appropriate templates from a searchable database, extracts relevant fields using AI, and renders documents in both editable (DOCX) and publication-ready (PDF) formats.

## System Architecture Overview

### High-Level Architecture Flow

```
User Request (Chat Message)
         |
         v
Intent Detection (AI Classification)
    /            \
   /              \
Document Request  Chat Request
   |                   |
   v                   v
Template Search     Chat Response
   |                (Return to User)
   v
Template Selection (AI-based Best Match)
   |
   v
Document Generation Pipeline
   |
   +---> Field Extraction (AI from user message)
   |
   +---> LaTeX Conversion (AI-powered)
   |
   +---> Dual Format Rendering
         |
         +---> PDF Generation (Puppeteer + LaTeX)
         |
         +---> DOCX Generation (docxtemplater)
   |
   v
Response with Base64 Encoded Files
```

## Feature Set

### 1. Intent Classification
- Automatically categorizes user messages as either "DOCUMENT" or "CHAT"
- Uses Google Gemini AI for intelligent classification
- Implements caching mechanism (30-minute TTL) to reduce API calls
- Provides fall-through to chat functionality for non-document requests

### 2. Template Management System
- Maintains searchable index of legal document templates
- Uses semantic embeddings for intelligent template matching
- Supports auto-discovery of new templates
- Implements file watching for real-time index updates
- Caches template metadata for performance optimization

### 3. Field Extraction Engine
- Analyzes user requests and extracts relevant information
- Maps extracted data to template-specific fields
- Supports multiple field types (text, address, amount, date)
- Provides fallback default values for missing information

### 4. Multi-Format Document Generation

#### PDF Generation
- Primary method: pdflatex (system command execution)
- Fallback method: Puppeteer-based HTML-to-PDF conversion
- Ensures LaTeX-to-HTML conversion for browser rendering
- Applies professional formatting and margins
- Generates print-ready documents

#### DOCX Generation
- Uses docxtemplater for template-based field substitution
- Preserves original formatting from template
- Supports field placeholder substitution with {field} syntax
- Creates editable Word documents

### 5. API Rate Limiting
- General endpoints: 10 requests per minute per IP
- Admin endpoints: 5 requests per minute per IP
- Prevents abuse and maintains system stability

## Installation & Setup

### Prerequisites
- Node.js 14.0 or higher
- npm or yarn package manager
- Google Gemini API key
- (Optional) pdflatex system package for native PDF generation

### Installation Steps

```bash
cd d:\my-projects\Bhashabondhu\Bhashabondhu

npm install

cp .env.example .env

GEMINI_API_KEY=your_api_key_here
GEMINI_MODEL=gemini-flash-latest
PORT=3000
```

### Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| express | ^5.2.1 | Web framework and REST API |
| @google/generative-ai | ^0.24.1 | AI intent detection and field extraction |
| @xenova/transformers | ^2.17.2 | Semantic embeddings for template matching |
| docxtemplater | ^3.45.0 | DOCX template rendering |
| pizzip | ^3.1.5 | ZIP file handling for DOCX |
| puppeteer | ^24.39.1 | HTML-to-PDF conversion (fallback) |
| dotenv | ^17.3.1 | Environment variable management |
| express-rate-limit | ^8.3.1 | Request rate limiting |
| mammoth | ^1.12.0 | DOCX text extraction |
| chokidar | ^4.0.3 | File system watching |
| redis | ^5.11.0 | Caching (optional) |

## API Endpoints

### 1. Chat & Document Generation Endpoint

**POST** `/chat`

Request body (JSON):
```json
{
  "message": "I need a letter of legal authority to collect documents",
  "userId": "user123"
}
```

Response (Document Request) - Status 200:
```json
{
  "success": true,
  "template": {
    "id": "template_001",
    "title": "Letter of Legal Authority",
    "file": "letter_of_legal_authority.docx"
  },
  "files": {
    "pdf": {
      "filename": "letter_of_legal_authority_1234567890.pdf",
      "mimeType": "application/pdf",
      "data": "base64_encoded_pdf_content..."
    },
    "docx": {
      "filename": "letter_of_legal_authority_1234567890.docx",
      "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "data": "base64_encoded_docx_content..."
    }
  }
}
```

Response (Chat Request) - Status 200:
```json
{
  "type": "chat",
  "response": "This is a conversational response to your query..."
}
```

### 2. Direct PDF Download Endpoint

**POST** `/download-pdf`

Request body (JSON):
```json
{
  "message": "I need a letter of legal authority to collect documents"
}
```

Response: Binary PDF file with Content-Disposition header for download

### 3. Direct DOCX Download Endpoint

**POST** `/download-docx`

Request body (JSON):
```json
{
  "message": "I need a letter of legal authority to collect documents"
}
```

Response: Binary DOCX file with Content-Disposition header for download

### 4. Template Index Rebuild Endpoint (Admin)

**POST** `/admin/templates/reindex`

Response:
```json
{
  "success": true,
  "message": "Template index rebuilt",
  "indexedTemplates": 15
}
```

### 5. Template Auto-Discovery Endpoint (Admin)

**POST** `/admin/templates/discover`

Response:
```json
{
  "success": true,
  "message": "Discovered and registered 3 new template(s)",
  "added": 3,
  "discovered": ["template_new_1", "template_new_2", "template_new_3"]
}
```

### 6. Health Check Endpoint

**GET** `/health`

Response:
```json
{
  "status": "ok"
}
```

## Service Architecture

### AI Service (`services/aiService.js`)

The AI Service orchestrates the entire document generation pipeline.

#### Key Functions

**detectIntent(message)**
- Analyzes user message to classify as DOCUMENT or CHAT
- Implements 30-minute caching to reduce API calls
- Returns: "DOCUMENT" or "CHAT"

**generateDocument(message)**
- Master orchestration function for document generation
- Executes 6-step pipeline:
  1. Search for matching templates using semantic similarity
  2. Select best template using AI-based scoring
  3. Extract fields from user request
  4. Convert DOCX to LaTeX format
  5. Generate PDF from LaTeX
  6. Generate DOCX from template with extracted fields
- Returns both PDF and DOCX buffers with metadata

**selectTemplate(candidates, query)**
- Evaluates template candidates based on relevance
- Uses Gemini AI to rank templates by user request alignment
- Considers: document type, tags, summary, user intent
- Returns selected template with reasoning

**extractFields(query, template)**
- Parses user message to extract field values
- Maps extracted data to template field schema
- Provides reasonable defaults for missing fields
- Returns JSON object with field key-value pairs

### LaTeX Service (`services/latexService.js`)

Handles LaTeX-to-PDF conversion with HTML rendering fallback.

#### Key Functions

**generateLatex(template, fields)**
- Substitutes field placeholders in LaTeX template
- Escapes special LaTeX characters in field values
- Handles special formatting for addresses, amounts, dates
- Returns: LaTeX source code ready for compilation

**compileLatexToPdf(latexSource)**
- Primary: Attempts native pdflatex compilation
- Fallback: Converts LaTeX to HTML, then renders PDF via Puppeteer
- Handles both Unix-style and Windows paths
- Returns: Binary PDF buffer

**latexToHtml(latex)**
- Comprehensive LaTeX-to-HTML conversion
- Handles:
  - Document structure commands
  - Text formatting (bold, italic, underline)
  - Alignment environments (center, flush-right, flush-left)
  - Font size commands (large, Large, LARGE, huge, small, tiny)
  - Horizontal rules and spacing commands
  - LaTeX special characters and escape sequences
- Returns: Valid HTML with embedded styling

**convertToLatex(docxText, fields)**
- AI-powered conversion of DOCX text to LaTeX format
- Inserts field values during conversion
- Uses Gemini to generate properly formatted LaTeX
- Returns: LaTeX source code with fields populated

### DOCX Rendering Service (`services/docxRenderService.js`)

Handles Word document template substitution.

#### Key Functions

**renderDocx(templatePath, fields)**
- Reads DOCX template from file system
- Initializes docxtemplater with field values
- Performs placeholder substitution ({field_name})
- Preserves original document formatting
- Returns: Binary DOCX buffer

### Template Service (`services/templateService.js`)

Manages template indexing and semantic search.

#### Key Functions

**initialize()**
- Loads all templates from templates/ directory
- Builds semantic embeddings using transformers
- Creates searchable index
- Called on server startup

**searchTemplates(query, filters, limit)**
- Performs semantic similarity search
- Returns top matching templates ranked by relevance
- Filters results based on document type and tags
- Returns: Array of template candidates with similarity scores

**startFileWatcher()**
- Monitors templates/ directory for changes
- Automatically reindexes when templates are added/modified
- Enables real-time template updates without server restart

## Data Flow & Processing Pipeline

### Document Generation Pipeline

```
User Message
     |
     v
Intent Classification
     |
     +---> DOCUMENT
     |        |
     |        v
     |    Search Templates (Semantic)
     |        |
     |        v
     |    Select Best Match (AI)
     |        |
     |        v
     |    Extract Fields (AI)
     |        |
     |        v
     |    Convert DOCX to LaTeX
     |        |
     |        v
     |    Parallel Processing
     |        |
     |        +---> PDF Compilation
     |        |    (pdflatex OR Puppeteer)
     |        |
     |        +---> DOCX Rendering
     |             (docxtemplater)
     |        |
     |        v
     |    Return Base64 Files
     |
     +---> CHAT
              |
              v
          Chat Response (AI)
              |
              v
          Return Response
```

## Configuration

### Environment Variables

Create `.env` file with:

```
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-flash-latest
GEMINI_URL=https://gemini.googleapis.com/v1/models/gemini-flash-latest:generateContent
PORT=3000
```

### Server Configuration

- **Port**: Configurable via PORT environment variable (default: 3000)
- **Rate Limiting**: 
  - Normal endpoints: 10 req/min
  - Admin endpoints: 5 req/min
  - Window: 60 seconds
- **Intent Cache TTL**: 30 minutes
- **Intent Cache Max Size**: 200 entries

## File Structure

```
Bhashabondhu/
├── server.js                  (Express server and API endpoints)
├── main.js                    (Legacy entry point)
├── package.json               (NPM dependencies)
├── .env                       (Environment configuration)
├── README.md                  (This file)
├── services/
│   ├── aiService.js          (AI orchestration and intent detection)
│   ├── latexService.js       (LaTeX compilation and HTML conversion)
│   ├── docxRenderService.js  (DOCX template rendering)
│   ├── templateService.js    (Template indexing and search)
│   ├── embeddingService.js   (Semantic embeddings)
│   └── templateIndexService.js (Index management)
├── templates/
│   ├── index.json            (Template metadata index)
│   └── *.docx               (Legal document templates)
├── temp/                      (Temporary files for LaTeX compilation)
│   └── embeddings_cache.json (Cached embeddings)
├── faiss_index/              (Vector database for semantic search)
│   └── embeddings_cache.json
├── plans/
│   └── template-architecture-plan.md (Architecture documentation)
├── scripts/
│   └── createStubTemplates.js (Template generation utilities)
└── chat_history.json          (User conversation history)
```

## Usage Examples

### Example 1: Generate Document via Browser Console

```javascript
fetch('http://localhost:3000/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ 
    message: 'I need a letter of legal authority to collect documents from the academic section' 
  })
})
.then(r => r.json())
.then(data => {
  if (data.files) {
    // Download PDF
    const pdfLink = document.createElement('a');
    pdfLink.href = 'data:application/pdf;base64,' + data.files.pdf.data;
    pdfLink.download = data.files.pdf.filename;
    pdfLink.click();
    
    // Download DOCX
    setTimeout(() => {
      const docxLink = document.createElement('a');
      docxLink.href = 'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,' + data.files.docx.data;
      docxLink.download = data.files.docx.filename;
      docxLink.click();
    }, 500);
  }
});
```

### Example 2: Generate Document via PowerShell

```powershell
$response = Invoke-WebRequest -Uri "http://localhost:3000/download-pdf" `
  -Method POST `
  -Headers @{"Content-Type"="application/json"} `
  -Body '{"message":"I need a letter of legal authority to collect documents"}'

[System.IO.File]::WriteAllBytes("C:\Downloads\letter.pdf", $response.Content)
Write-Host "PDF downloaded successfully"
```

### Example 3: Generate Document via curl

```bash
curl -X POST http://localhost:3000/download-pdf \
  -H "Content-Type: application/json" \
  -d '{"message":"I need a letter of legal authority to collect documents"}' \
  -o "letter.pdf"
```

### Example 4: Use in Postman

1. Create POST request to `http://localhost:3000/download-pdf`
2. Set Body to JSON with message parameter
3. Click Send
4. Postman automatically offers download button

## Error Handling

### Common Error Scenarios

#### 1. Template Not Found
```json
{
  "error": "No matching templates found"
}
```
Solution: Ensure templates are indexed and available in templates/ directory

#### 2. PDF Generation Failed
```json
{
  "error": "PDF generation failed",
  "pdfError": "pdflatex not found on system"
}
```
Solution: Install pdflatex or rely on Puppeteer fallback

#### 3. Rate Limit Exceeded
```json
{
  "error": "Too many requests, please try again later"
}
```
Solution: Wait 60 seconds before making next request from same IP

#### 4. Invalid Message Parameter
```json
{
  "error": "Message is required"
}
```
Solution: Include non-empty message field in request body

#### 5. DOCX Generation Failed
```json
{
  "error": "DOCX generation failed"
}
```
Solution: Verify template file exists and is valid DOCX format

## Performance Considerations

### Optimization Strategies

1. **Intent Caching**: 30-minute TTL caches intent classifications to reduce Gemini API calls
2. **Template Indexing**: Semantic embeddings are cached to avoid recomputation
3. **Parallel Processing**: PDF and DOCX generation happen concurrently
4. **Rate Limiting**: Protects system from abuse and maintains responsiveness
5. **File Watching**: Automatically updates index when templates change

### Performance Metrics

- Intent Detection: ~500ms (cached) / ~2000ms (API call)
- Template Search: ~100-200ms
- Field Extraction: ~1500-2000ms
- LaTeX to PDF: ~1000-3000ms (depends on method)
- DOCX Generation: ~500-1000ms
- Total Document Generation: ~4-8 seconds average

## Troubleshooting Guide

### Issue: Server won't start

**Symptoms**: Exit code 1 when running `node server.js`

**Solutions**:
1. Verify all dependencies installed: `npm install`
2. Check .env file exists with valid GEMINI_API_KEY
3. Ensure port 3000 is not in use: `netstat -ano | findstr :3000`
4. Check Node.js version: `node --version` (should be 14+)

### Issue: PDF generation producing empty/corrupted files

**Symptoms**: PDF downloads but opens as blank or corrupted

**Solutions**:
1. Check if pdflatex is installed: `where pdflatex` (Windows) or `which pdflatex` (Unix)
2. Verify Puppeteer is working: Check browser launch in logs
3. Ensure LaTeX templates are valid
4. Check temp directory has write permissions

### Issue: DOCX files showing placeholder text instead of values

**Symptoms**: DOCX downloads with {{field_name}} still visible

**Solutions**:
1. Verify field extraction is working: Check AI Service logs
2. Ensure template has correct placeholders: {field_name}
3. Verify field names match template schema exactly
4. Check for special characters in field values

### Issue: Extremely slow document generation

**Symptoms**: Document generation takes >15 seconds

**Solutions**:
1. Monitor Gemini API latency
2. Check system resources (CPU, memory)
3. Verify network connectivity to Google API
4. Consider upgrading from Puppeteer to native pdflatex
5. Implement request queuing for concurrent requests

## Development & Extension

### Adding New Templates

1. Create DOCX file with placeholder text: {field_name}
2. Place in templates/ directory
3. Run `/admin/templates/discover` endpoint
4. System automatically indexes and indexes new template

### Adding Custom Field Types

Edit `generateLatex()` in latexService.js to handle new field types:

```javascript
if (key.includes('custom_field')) {
  escapedValue = formatCustom(value || '');
}
```

### Implementing Custom Intent Types

Extend `detectIntent()` in aiService.js:

```javascript
if (response.includes('INVOICE')) {
  return 'INVOICE';
}
```

### Adding New Endpoints

Edit server.js to add new endpoints:

```javascript
app.post("/new-endpoint", limiter, async (req, res) => {
  // Implementation
});
```

## Security Considerations

### 1. API Rate Limiting
- Implemented per IP address
- Configurable rate limits
- Prevents brute force and DoS attacks

### 2. LaTeX Injection Prevention
- All user inputs escaped before LaTeX compilation
- Special characters properly handled
- Command injection protected

### 3. File System Security
- Templates stored in restricted directory
- Temp files cleaned up after compilation
- No direct file system access via API

### 4. Environment Variables
- Sensitive data (API keys) stored in .env
- Never committed to version control
- .env file should be git-ignored

## Maintenance & Monitoring

### Regular Tasks

1. **Monitor API Logs**: Check for error patterns
2. **Clean Temp Directory**: Manually clean `/temp` if space becomes issue
3. **Update Dependencies**: Regular `npm audit` and `npm update`
4. **Rebuild Template Index**: Run `/admin/templates/reindex` monthly
5. **Review Cache Performance**: Monitor intent cache hit rates

### Logging

- Server events logged to console
- Errors printed with stack traces
- Request/response data available in logs
- Recommendation: Implement centralized logging solution

## Future Enhancements

1. Database integration for persistent storage
2. Multi-language support for document generation
3. Electronic signature integration
4. Template version control and rollback
5. Advanced analytics and usage reporting
6. User authentication and authorization
7. Document encryption and secure transmission
8. Batch document generation
9. Webhook support for asynchronous processing
10. GraphQL API alternative

## Support & Contact

For detailed technical discussions, refer to inline code comments using Kolkata Bengali style language conventions that provide context-specific implementation details.

## License

Proprietary - All rights reserved

## Version History

- **v1.0.0** (March 2026): Initial release with PDF and DOCX generation, template search, and AI-powered field extraction
