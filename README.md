# KnowFlow AI – Enterprise AI Knowledge Assistant

KnowFlow AI is a full-stack knowledge assistant for uploading PDF documents and asking questions in natural language. It combines document extraction, OCR, embeddings, vector and keyword retrieval, and Gemini answer generation to provide answers grounded in a user's uploaded documents.

The application includes a React and Vite frontend and a Node.js/Express API. MongoDB stores users, document metadata, extracted chunks, and chat history; Pinecone stores searchable vector records.

## Table of Contents

- [Project Overview](#project-overview)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Workflow](#project-workflow)
- [How RAG Works in This Project](#how-rag-works-in-this-project)
- [Hybrid Search and Reciprocal Rank Fusion](#hybrid-search-and-reciprocal-rank-fusion)
- [Project Folder Structure](#project-folder-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [How to Run the Application](#how-to-run-the-application)
- [API Routes](#api-routes)
- [Future Improvements](#future-improvements)
- [Author and GitHub Repository](#author-and-github-repository)

## Project Overview

KnowFlow AI helps individuals and teams search their PDF knowledge through natural-language questions. It uses retrieval-augmented generation (RAG) to find relevant passages in a user's documents and generate answers grounded in those passages, with document and page references.

## Key Features

### Phase 1 — Completed

- User registration and login with bcrypt password hashing and JWT authentication.
- Authenticated PDF upload with a 10 MB upload limit and per-user document listing.
- PDF text extraction with PDF.js and English OCR fallback with Tesseract.js for pages with little or no extractable text.
- Page-aware text chunking, Gemini embeddings, MongoDB chunk storage, and Pinecone vector storage.
- Hybrid semantic and keyword retrieval, with Reciprocal Rank Fusion (RRF) to combine ranked results.
- Context-grounded answers generated with Gemini, with source filenames and page numbers.
- Conversation history, follow-up question rewriting, document-scoped chat, and source links that open the associated PDF page.
- User-scoped document and conversation operations, including document and conversation deletion.

## Technology Stack

| Area | Technologies |
| --- | --- |
| Frontend | React, React Router, Vite, Axios, React Markdown |
| Backend | Node.js, Express.js |
| Database and authentication | MongoDB, Mongoose, JWT (`jsonwebtoken`), `bcryptjs` |
| Uploads and PDF processing | Multer, PDF.js (`pdfjs-dist`), Tesseract.js, `@napi-rs/canvas` |
| Generative AI and embeddings | Google Gemini API through `@google/genai`; embedding model `gemini-embedding-2` |
| Vector search | Pinecone JavaScript SDK |
| Retrieval | MongoDB text search, Pinecone dense-vector search, Reciprocal Rank Fusion |

## System Architecture

```mermaid
flowchart LR
    Browser["React + Vite browser app"]
    API["Express API<br/>JWT-protected routes"]
    Mongo[("MongoDB<br/>users, documents, chunks, chats")]
    Files[("Backend local PDF storage")]
    Extract["PDF.js extraction<br/>Tesseract.js OCR fallback"]
    Chunk["Page-aware chunking"]
    Embed["Gemini Embedding 2<br/>768-dimensional vectors"]
    Pinecone[("Pinecone<br/>vector records")]
    Hybrid["Hybrid retrieval<br/>Pinecone + MongoDB text search"]
    RRF["RRF result fusion"]
    Gemini["Gemini answer generation"]

    Browser <-->|"JSON / PDF requests"| API
    API <--> Mongo
    API --> Files
    Files --> Extract --> Chunk --> Embed
    Chunk --> Mongo
    Embed --> Pinecone
    API --> Hybrid
    Hybrid <--> Pinecone
    Hybrid <--> Mongo
    Hybrid --> RRF --> Gemini --> API
```

MongoDB stores user accounts, document records, extracted chunks, and conversations. Pinecone stores vectors and searchable chunk metadata. Uploaded PDF files are written to the backend's local `public/temp` directory.

## Project Workflow

1. A user registers or signs in. The backend returns a JWT that the frontend sends as a bearer token on protected API requests.
2. The user uploads a PDF from the dashboard. The backend validates the upload, stores it locally, creates a MongoDB document record, and processes it.
3. Extracted page text is split into overlapping chunks. Each chunk is embedded with Gemini and stored in MongoDB and Pinecone.
4. The user asks a question in chat, optionally scoped to a selected document or an existing conversation.
5. The backend searches both Pinecone and MongoDB, fuses the results, and sends relevant context to Gemini.
6. The answer and its source references are saved in the conversation. The frontend displays the answer and lets the user open a cited PDF page.

## How RAG Works in This Project

### Ingestion

1. **Upload:** The authenticated `POST /api/v1/documents/upload` endpoint accepts a multipart form field named `document`. Multer stores the PDF locally, limits uploads to 10 MB, and allows files with the `application/pdf` MIME type.
2. **Text extraction:** PDF.js extracts text page by page. Pages with fewer than 20 normalized characters are rendered to an image and passed to Tesseract.js with the English language setting.
3. **Chunking:** Text is split per page into chunks of up to 1,000 characters, with 200 characters of overlap. Chunk records retain the page number and chunk index.
4. **Embedding:** The backend sends chunks sequentially to Gemini's `gemini-embedding-2` model and requests 768-dimensional embeddings. A short delay is used between requests.
5. **Storage:** Chunk text and metadata are stored in MongoDB for keyword retrieval. Pinecone receives the corresponding embeddings and metadata for semantic retrieval. A document is marked completed after processing succeeds; processing failures are recorded as failed.

### Question answering

1. The backend checks that an optional selected document belongs to the authenticated user and has completed processing.
2. When conversation history is available, the latest question is rewritten as a standalone query using the primary Gemini model. If rewriting fails, the original question is used.
3. Semantic and keyword searches run in parallel with user ownership filters and, when selected, a document filter.
4. Semantic results below `RAG_MIN_SIMILARITY_SCORE` are removed. Keyword results are not subject to that vector-score threshold.
5. RRF combines the ranked results and retains up to 12 chunks. These chunks seed the answer context.
6. The backend can expand the context with chunks from the same multi-page section in each retrieved document. Section boundaries are determined from page headings, and expansion is limited to the selected section's page range so it does not cross into the next detected section.
7. If no chunks remain, the backend returns an unavailable response without calling the answer-generation model. Otherwise, Gemini is prompted to answer only from the retrieved and section-expanded context and return structured answerability and answer fields.
8. For supported answers, the backend filters sources to pages cited in the generated answer. It supports page-only and filename-based citations, expands page ranges into individual pages, and removes duplicate sources by document ID and page number. Only pages in the authorized context are eligible. The backend saves the user question, assistant answer, and sources in MongoDB.

The model prompt explicitly treats document text as reference data rather than instructions. The UI renders assistant Markdown and turns matching filename/page citations into links that retrieve the authenticated PDF and open it at the cited page.

## Hybrid Search and Reciprocal Rank Fusion

KnowFlow AI combines two retrieval methods:

- **Semantic search:** The question is embedded with `gemini-embedding-2` and searched against dense vectors in Pinecone. The search returns up to ten results and filters by the authenticated user and optional document.
- **Keyword search:** MongoDB's text index searches stored chunk text. It returns up to 15 ranked results using the same user and optional document filters.
- **Similarity threshold:** `RAG_MIN_SIMILARITY_SCORE` filters Pinecone results only. The default is `0.50`.
- **RRF:** The backend combines the semantic and keyword ranked lists using reciprocal rank fusion, adding `1 / (k + rank)` for each result list in which a chunk appears, with `k = 60`. Duplicate chunks are counted once per list, and the fused ranking is capped at 12 chunks. Section-aware context expansion may then add other chunks from the selected sections.

Semantic search finds meaning-related passages, while keyword search can find exact terms; RRF combines their rankings so both can contribute to the answer context.

## Project Folder Structure

```text
knowflow-ai/
├── README.md
├── .gitignore
├── backend/
│   ├── package.json
│   ├── package-lock.json
│   ├── public/
│   │   └── temp/                  # Runtime PDF uploads; ignored by Git
│   └── src/
│       ├── app.js                 # Express app, middleware, and API mounts
│       ├── index.js               # Environment loading, DB connection, server start
│       ├── controllers/           # Authentication, documents, and chat handlers
│       ├── db/                    # MongoDB connection
│       ├── middlewares/           # JWT verification, uploads, error responses
│       ├── models/                # User, document, chunk, and conversation schemas
│       ├── routes/                # Authentication, document, and chat routes
│       ├── services/              # PDF, chunking, embeddings, retrieval, RAG, Pinecone
│       └── utils/                 # API response/error helpers and async handler
└── frontend/
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/                    # Static icons
    └── src/
        ├── App.jsx                # Client-side routes
        ├── components/            # Protected route wrapper
        ├── pages/                 # Login, registration, dashboard, chat
        ├── services/              # Shared Axios client
        ├── App.css
        └── index.css
```

## Installation and Setup

### Prerequisites

- Node.js **20.19+** or **22.12+**, and npm.
- A MongoDB instance, local or hosted.
- A Google Gemini API key with access to the configured generative and embedding models.
- A Pinecone API key and index configured to accept the 768-dimensional embeddings used by this project.

### Install dependencies

From the project root, install each package separately:

```bash
cd backend
npm ci
```

In another terminal:

```bash
cd frontend
npm ci
```

### Configure the backend

Create or update `backend/.env` with the variables listed below. Use your own MongoDB connection string and service credentials locally; do not commit real secrets. The repository ignores `.env` files.

## Environment Variables

| Variable | Required | Default / purpose |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000`. |
| `MONGODB_URI` | Yes | MongoDB connection string. |
| `JWT_SECRET` | Yes | Secret used to sign and verify access tokens. |
| `GEMINI_API_KEY` | Yes | Google Gemini API credential for embeddings and generation. |
| `PINECONE_API_KEY` | Yes | Pinecone API credential. |
| `PINECONE_INDEX_NAME` | Yes | Existing Pinecone index name. |
| `GEMINI_PRIMARY_MODEL` | No | Primary generation model; defaults to `gemini-3.5-flash`. |
| `GEMINI_FALLBACK_MODEL` | No | Fallback generation model; defaults to `gemini-3.5-flash-lite`. |
| `RAG_MIN_SIMILARITY_SCORE` | No | Pinecone similarity threshold from `0` to `1`; defaults to `0.50`. |

Example shape for a local development `backend/.env` file (replace credential placeholders with values in your local file):

```dotenv
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/knowflow-ai
JWT_SECRET=replace-with-a-long-random-secret
GEMINI_API_KEY=your-gemini-api-key
PINECONE_API_KEY=your-pinecone-api-key
PINECONE_INDEX_NAME=your-pinecone-index
GEMINI_PRIMARY_MODEL=gemini-3.5-flash
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
RAG_MIN_SIMILARITY_SCORE=0.50
```

`PORT`, the two model names, and the similarity threshold are optional in the backend code. If the threshold is missing or invalid, the backend logs a warning and uses `0.50`.

The frontend currently targets `http://localhost:5000/api/v1` directly in `frontend/src/services/api.js`; it does not read a frontend API URL environment variable. If you run the backend on a different port or host, update that API base URL.

## How to Run the Application

Start MongoDB and ensure the backend environment variables are set. Run the backend in one terminal:

```bash
cd backend
npm run dev
```

For a non-watch backend process, use `npm start` instead.

Run the frontend in a second terminal:

```bash
cd frontend
npm run dev
```

Open the Vite URL printed in the frontend terminal (normally `http://localhost:5173`). The backend defaults to `http://localhost:5000`; its health endpoint is `http://localhost:5000/api/health`.

Available package scripts:

| Package | Command | Purpose |
| --- | --- | --- |
| Backend | `npm run dev` | Start the API with Nodemon. |
| Backend | `npm start` | Start the API with Node.js. |
| Frontend | `npm run dev` | Start the Vite development server. |
| Frontend | `npm run build` | Create the frontend production build. |
| Frontend | `npm run preview` | Preview the production build locally. |
| Frontend | `npm run lint` | Run ESLint. |

There is no root-level package script; run commands from the corresponding `backend` or `frontend` directory.

## API Routes

All routes except the health check and registration/login require a bearer JWT.

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Backend health response. |
| `POST` | `/api/v1/auth/register` | Register an account. |
| `POST` | `/api/v1/auth/login` | Log in and receive a JWT. |
| `GET` | `/api/v1/auth/me` | Get the authenticated user. |
| `POST` | `/api/v1/auth/logout` | Invalidate the current token version. |
| `POST` | `/api/v1/documents/upload` | Upload and process a PDF; multipart field: `document`. |
| `GET` | `/api/v1/documents/all` | List the authenticated user's documents. |
| `GET` | `/api/v1/documents/:documentId` | Get an owned document record. |
| `GET` | `/api/v1/documents/:documentId/file` | Stream an owned PDF. |
| `DELETE` | `/api/v1/documents/:documentId` | Delete an owned PDF, its Pinecone chunks, and its document record. |
| `POST` | `/api/v1/chat/ask` | Ask a question; can include `conversationId` and/or `documentId`. |
| `GET` | `/api/v1/chat/conversations` | List the authenticated user's conversations. |
| `GET` | `/api/v1/chat/conversations/:conversationId` | Get an owned conversation and messages. |
| `DELETE` | `/api/v1/chat/conversations/:conversationId` | Delete chat history only; uploaded PDFs remain. |

## Future Improvements

### Phase 2: Improve RAG Quality

- Add a retrieval evaluation set and measure answer relevance, groundedness, and citation accuracy.
- Experiment with chunk boundaries, chunk sizes, and retrieval limits using representative documents.
- Improve ranking and context selection for long or overlapping documents.

### Phase 3: Testing and Reliability

- Add automated unit and integration tests for routes, document processing, retrieval, and answer generation.
- Add repeatable PDF fixtures and mock external Gemini and Pinecone calls in tests.
- Improve background processing, retry visibility, and operational logging for large uploads.

### Phase 4: Advanced Features

- Add support for additional document formats.
- Add document collections, sharing, or team workspaces.
- Add richer document management and conversation organization.

### Phase 5: Deployment

- Configure production API origins, HTTPS, and secure secret management.
- Move uploaded files to managed object storage and define retention and backup policies.
- Add production monitoring, alerting, and automated build/release workflows.

## Author and GitHub Repository

- **Author:** [Amaan Mulla](https://github.com/Amaan-Mulla)
- **GitHub repository:** [Amaan-Mulla/knowflow-ai](https://github.com/Amaan-Mulla/knowflow-ai)