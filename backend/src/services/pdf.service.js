const fs = require("fs");
const path = require("path");

// Minimum trimmed length before we treat PDF.js text as usable.
// Shorter pages fall back to OCR (scanned / image-only pages).
const MIN_MEANINGFUL_TEXT_LENGTH = 20;

// Higher scale improves OCR quality on small slide text.
const OCR_RENDER_SCALE = 2.0;

const PDFJS_ROOT = path.join(__dirname, "../../node_modules/pdfjs-dist");

const hasMeaningfulText = (text) => {
    const normalized = String(text || "")
        .replace(/\s+/g, " ")
        .trim();

    return normalized.length >= MIN_MEANINGFUL_TEXT_LENGTH;
};

const extractTextItems = (textContent) => {
    const textItems = textContent.items || [];

    return textItems
        .map((item) => item.str)
        .join(" ");
};

const renderPageToPngBuffer = async (pdf, page) => {
    const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
    const canvasFactory = pdf.canvasFactory;
    const canvasAndContext = canvasFactory.create(
        viewport.width,
        viewport.height
    );

    try {
        await page.render({
            canvas: canvasAndContext.canvas,
            canvasContext: canvasAndContext.context,
            viewport
        }).promise;

        return canvasAndContext.canvas.toBuffer("image/png");
    } finally {
        canvasFactory.destroy(canvasAndContext);
    }
};

const ocrPageImage = async (worker, imageBuffer, pageNumber) => {
    try {
        const result = await worker.recognize(imageBuffer);
        return result?.data?.text || "";
    } catch (error) {
        throw new Error(
            `OCR failed on page ${pageNumber}: ${error.message || error}`
        );
    }
};

const extractTextFromPDF = async (filePath) => {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

    const data = new Uint8Array(fs.readFileSync(filePath));

    const pdf = await pdfjsLib.getDocument({
        data,
        cMapUrl: `${PDFJS_ROOT}/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${PDFJS_ROOT}/standard_fonts/`
    }).promise;

    const pages = [];
    let ocrWorker = null;
    let ocrPages = 0;

    const fileName = path.basename(filePath);

    console.log(`[PDF] Extracting "${fileName}" (${pdf.numPages} pages)`);

    try {
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            const page = await pdf.getPage(pageNumber);
            const textContent = await page.getTextContent();
            let pageText = extractTextItems(textContent);

            if (!hasMeaningfulText(pageText)) {
                // Lazy-create OCR worker only when a page needs it
                if (!ocrWorker) {
                    const { createWorker } = require("tesseract.js");
                    ocrWorker = await createWorker("eng");
                }

                const imageBuffer = await renderPageToPngBuffer(pdf, page);
                pageText = await ocrPageImage(ocrWorker, imageBuffer, pageNumber);
                ocrPages += 1;
            }

            pages.push({
                pageNumber,
                text: pageText
            });

            page.cleanup();
        }
    } finally {
        if (ocrWorker) {
            await ocrWorker.terminate();
        }
    }

    const totalChars = pages.reduce(
        (sum, page) => sum + (page.text ? page.text.length : 0),
        0
    );

    console.log(
        `[PDF] "${fileName}" done — ocrPages=${ocrPages}/${pdf.numPages}, totalChars=${totalChars}`
    );

    return pages;
};

module.exports = extractTextFromPDF;
