const chunkText = (pages, chunkSize = 1000, overlap = 200) => {

    if (overlap >= chunkSize || overlap < 0) {
        throw new Error("Overlap must be smaller than chunk size");
    }

    const chunks = [];

    // Process each PDF page
    for (const page of pages) {

        const text = page.text.trim();

        let start = 0;
        let chunkIndex = 0;

        while (start < text.length) {

            let end = Math.min(start + chunkSize, text.length);

            // Avoid cutting a word in the middle
            if (end < text.length) {
                const lastSpace = text.lastIndexOf(" ", end);

                if (lastSpace > start + chunkSize * 0.6) {
                    end = lastSpace;
                }
            }

            const chunk = text.slice(start, end).trim();

            if (chunk) {
                chunks.push({
                    chunkIndex,
                    pageNumber: page.pageNumber,
                    text: chunk
                });

                chunkIndex++;
            }

            if (end === text.length) {
                break;
            }

            // Move forward while keeping some overlap
            start = end - overlap;
        }
    }

    return chunks;
};

module.exports = chunkText;
