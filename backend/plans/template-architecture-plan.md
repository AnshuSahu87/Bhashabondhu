# Scalable template retrieval + DOCX rendering architecture plan

## Goals
- Move from prompt-dumping all templates to a scalable retrieval + selection pipeline.
- Maintain DOCX formatting using template-driven rendering.
- Support GitHub-deployed template updates by rebuilding registry + vector index at startup (and optionally via admin endpoint).

## Target architecture (high level)
```
Client -> POST /chat
  -> detectIntent
     -> if DOCUMENT:
        1) retrieveTemplates(query)
        2) selectTemplate(candidates, query)
        3) extractFields(query, template.schema)
        4) renderDocx(template.docx, fields)
        5) return docx (or docx + preview text)
     -> else chatResponse
```

## Core design choices
- **Storage**: local `templates/` folder + metadata registry file for deterministic discovery.
- **Retrieval**: FAISS index persisted in `faiss_index/` (already present) for semantic similarity on template summaries.
- **Selection**: combine similarity score + metadata filters (jurisdiction, doc_type, language, tags).
- **Rendering**: use `docxtemplater` + `pizzip` to preserve DOCX formatting and fill placeholders.

## Template registry and data formats
### 1) Template registry: `templates/index.json`
Defines metadata and placeholders for each template. Example schema:
```json
{
  "version": 1,
  "templates": [
    {
      "id": "lease-agreement-india",
      "file": "lease-agreement-india.docx",
      "title": "Lease Agreement (India)",
      "doc_type": "lease_agreement",
      "jurisdiction": "IN",
      "language": "en",
      "tags": ["property", "rental"],
      "summary": "Residential lease agreement in India",
      "fields": [
        { "name": "landlord_name", "type": "string", "required": true },
        { "name": "tenant_name", "type": "string", "required": true },
        { "name": "rent_amount", "type": "money", "required": true }
      ]
    }
  ]
}
```

### 2) Vector index metadata: `faiss_index/index.json`
- Maps FAISS vector IDs -> template IDs and metadata fields used for filtering.
```json
{
  "version": 1,
  "model": "text-embedding-xxx",
  "items": [
    { "vector_id": 0, "template_id": "lease-agreement-india" }
  ]
}
```

### 3) Template placeholders
- Use `docxtemplater` fields like `{{landlord_name}}` in DOCX.
- Optional: sections/loops using `{{#clauses}}...{{/clauses}}` for repeating content.

## Proposed API flow and services
### `services/templateService.js`
- `loadRegistry()` → read `templates/index.json`.
- `buildIndex()` → compute embeddings for template `summary`/`title` + store FAISS.
- `retrieveTemplates(query, filters)` → vector search + metadata filter.
- `getTemplateById(id)` → read registry entry + file path.

### `services/aiService.js`
- Add `extractFields(query, template)` → structured JSON output based on `template.fields`.
- Add `selectTemplate(query, candidates)` → pick best template with reasoning.
- Update `generateDocument()` to call retrieval + selection + extraction + render.

### `services/docxRenderService.js` (new)
- `renderTemplate(templatePath, data)` → returns Buffer for DOCX output.
- Uses `docxtemplater` + `pizzip` + `fs`.

### `server.js`
- If intent is DOCUMENT, return docx file (Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document).
- Optionally return JSON with `downloadUrl` for future storage.
- Add admin endpoint `POST /admin/templates/reindex` (optional) to rebuild index.

## Dependencies
- Add:
  - `docxtemplater`
  - `pizzip`
  - `@microsoft/semantic-kernel` or `@google/generative-ai` embeddings (if using Gemini embeddings) OR `openai` if preferred
  - `faiss-node` (Node bindings) or a JS FAISS wrapper
- Keep `mammoth` for raw text extraction if needed for preview.

## File-level changes (concrete)
### New files
- `templates/index.json` → template metadata registry.
- `services/docxRenderService.js` → DOCX rendering via `docxtemplater`.
- `services/embeddingService.js` → embedding generation for summaries.
- `services/templateIndexService.js` → build/load FAISS index + metadata map.
- `plans/template-architecture-plan.md` → this plan.

### Modified files
- `services/templateService.js` → registry loading + retrieval interface (no raw dumping).
- `services/aiService.js` → template selection + field extraction + rendering pipeline.
- `server.js` → return DOCX or download URL; optional reindex endpoint.
- `package.json` → add new dependencies.

## Recommended deployment behavior
- On app startup:
  1) load `templates/index.json`
  2) verify template files exist
  3) build FAISS index if missing or stale
- For GitHub-updated templates: rebuild index on startup and/or via admin endpoint.

## Mermaid (pipeline)
```mermaid
flowchart LR
  A[User request] --> B[detectIntent]
  B -->|DOCUMENT| C[retrieveTemplates]
  C --> D[selectTemplate]
  D --> E[extractFields]
  E --> F[renderDocx]
  F --> G[Return docx]
  B -->|CHAT| H[chatResponse]
```
