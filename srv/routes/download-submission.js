const cds = require('@sap/cds');
const router = require('express').Router();

router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return res.status(400).send("Missing Submission ID");

        const { Submissions } = cds.entities('my.sms');
        const submission = await cds.run(SELECT.one.from(Submissions)
            .columns('ID', 'contentBase64', 'fileName', 'mediaType')
            .where({ ID: id }));
        
        if (!submission) {
            return res.status(404).send("Submission not found");
        }
        
        console.log(`[Download] Starting download for Submission ID: ${id}`);
        console.log(`[Download] Raw DB fields: contentBase64Len=${submission.contentBase64 ? submission.contentBase64.length : 0}`);

        let fileContent = null;
        if (submission.contentBase64) {
            try {
                console.log('[Download] Using contentBase64 as primary source...');
                fileContent = Buffer.from(submission.contentBase64, 'base64');
                console.log(`[Download] Decoded Buffer Length: ${fileContent.length}`);
            } catch (e) {
                console.error("Failed to decode contentBase64:", e);
            }
        }

        if (!fileContent) {
            console.error(`Download failed for ID ${id}: No content available.`);
            return res.status(404).send("No content available for this submission");
        }

        // Diagnostics
                const preview = fileContent.slice(0, 20).toString('hex');
                console.log(`[Download] Hex Preview (first 20 bytes): ${preview}`);
                console.log(`[Download] Final payload type: Buffer, length=${fileContent.length}`);

        const fileName = submission.fileName || `submission_${id}.bin`;
        const mediaType = submission.mediaType || 'application/octet-stream';

        res.setHeader('Content-Type', mediaType);
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        res.setHeader('Content-Length', String(fileContent.length));
        res.send(fileContent);

    } catch (error) {
        console.error("Download failed:", error);
        res.status(500).send("Internal Server Error during file download");
    }
});

module.exports = router;
