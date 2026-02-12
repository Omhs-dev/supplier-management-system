require('dotenv').config();
const cds = require('@sap/cds');
const express = require('express');
const multer = require('multer');
const { Parser } = require('json2csv');
const csvParse = require('csv-parser');
const Seven = require('node-7z');
const sevenBin = require('7zip-bin');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const upload = multer({ dest: 'uploads/' });

cds.on('bootstrap', (app) => {

    app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-supplier-email, x-access-code');

        if (req.method === 'OPTIONS') {
            return res.sendStatus(204);
        }

        next();
    });

    app.get('/', (req, res) => {
        res.status(200).send('SRV Service is running. Use /adminportal or /supplierportal via Router.');
    });

    app.use(express.json({ limit: '10mb' }));
    app.use(express.text({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // --- IMPORT CSV ---
    app.post('/import-suppliers', upload.single('file'), async (req, res) => {
        try {
            if (!req.file) return res.status(400).send('No file uploaded');

            const results = [];
            fs.createReadStream(req.file.path)
                .pipe(csvParse())
                .on('data', (data) => results.push(data))
                .on('end', async () => {
                    const { Suppliers } = cds.entities('my.sms');
                    
                    try {
                        // Assuming CSV headers: ID,name,email
                        // If ID is missing or new, generate one.
                        // Actually, CSV export includes ID.
                        // We can use UPSERT or INSERT. 
                        // Let's iterate and upsert.
                        
                        await cds.tx(req, async (tx) => {
                            for (const row of results) {
                                if (row.name && row.email) {
                                    const id = row.ID || uuidv4();
                                    // Basic UPSERT check
                                    const exists = await tx.run(SELECT.one.from(Suppliers).where({ID: id}));
                                    if(exists) {
                                        await tx.run(UPDATE(Suppliers).set({name: row.name, email: row.email}).where({ID: id}));
                                    } else {
                                        await tx.run(INSERT.into(Suppliers).entries({
                                            ID: id,
                                            name: row.name,
                                            email: row.email
                                        }));
                                    }
                                }
                            }
                        });

                        fs.unlinkSync(req.file.path);
                        res.json({ message: `Successfully imported ${results.length} suppliers.` });
                    } catch (dbError) {
                        console.error("DB Import Error", dbError);
                        res.status(500).send("Database error during import: " + dbError.message);
                        fs.unlinkSync(req.file.path);
                    }
                });

        } catch (err) {
            console.error(err);
            res.status(500).send('Import failed');
        }
    });

    // --- EXPORT 7Z w/ PASSWORD ---
    app.post('/export-suppliers', async (req, res) => {
        try {
            const { password } = req.body;
            if (!password) return res.status(400).send("Password required for encryption");

            const { Suppliers } = cds.entities('my.sms');
            const suppliers = await cds.run(SELECT.from(Suppliers));
            
            const fields = ['ID', 'name', 'email'];
            const json2csvParser = new Parser({ fields });
            const csvData = json2csvParser.parse(suppliers);

            const tempId = uuidv4();
            const tempDir = path.join(__dirname, '..', 'temp');
            if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

            const csvPath = path.join(tempDir, `suppliers_${tempId}.csv`);
            const zipPath = path.join(tempDir, `suppliers_${tempId}.7z`);

            fs.writeFileSync(csvPath, csvData);

            const cleanupTempFiles = () => {
                if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
                if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
            };

            const sendCsvFallback = () => {
                if (res.headersSent) return;
                res.setHeader('Content-Type', 'text/csv; charset=utf-8');
                res.setHeader('Content-Disposition', `attachment; filename="suppliers_${tempId}.csv"`);
                res.status(200).send(csvData);
                cleanupTempFiles();
            };

            try {
                if (fs.existsSync(sevenBin.path7za)) {
                    fs.chmodSync(sevenBin.path7za, 0o755);
                }
            } catch (chmodErr) {
                console.error("7z chmod error:", chmodErr);
                return sendCsvFallback();
            }

            const myStream = Seven.add(zipPath, csvPath, {
                password: password,
                $bin: sevenBin.path7za,
                recursive: true
            });

            myStream.on('end', () => {
                res.download(zipPath, 'suppliers_encrypted.7z', (err) => {
                    cleanupTempFiles();
                });
            });

            myStream.on('error', (err) => {
                console.error("7z error:", err);
                sendCsvFallback();
            });

        } catch (err) {
            console.error(err);
            res.status(500).send("Export failed");
        }
    });

    app.get('/download-submission/:id', async (req, res) => {
        try {
            const rawId = decodeURIComponent(req.params.id || '');
            const submissionId = rawId.replace(/^guid'/i, '').replace(/'$/, '');
            const { Submissions } = cds.entities('my.sms');

            const record = await cds.run(
                SELECT.one.from(Submissions)
                    .columns('ID', 'fileName', 'mediaType', 'content', 'contentBase64')
                    .where({ ID: submissionId })
            );

            if (!record) {
                return res.status(404).send('Submission not found');
            }

            if (!record.content && !record.contentBase64) {
                return res.status(404).send('No file content found');
            }

            let fileBuffer;
            if (Buffer.isBuffer(record.content)) {
                fileBuffer = record.content;
            } else if (typeof record.content === 'string') {
                fileBuffer = Buffer.from(record.content, 'base64');
            } else if (record.content?.type === 'Buffer' && Array.isArray(record.content.data)) {
                fileBuffer = Buffer.from(record.content.data);
            } else if (typeof record.contentBase64 === 'string') {
                fileBuffer = Buffer.from(record.contentBase64, 'base64');
            }

            if (!fileBuffer || fileBuffer.length === 0) {
                return res.status(404).send('No file content found');
            }

            const mediaType = record.mediaType || 'application/pdf';
            const fileName = record.fileName || `submission-${record.ID}.pdf`;

            res.setHeader('Content-Type', mediaType);
            res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
            return res.status(200).send(fileBuffer);
        } catch (err) {
            console.error('Download submission error:', err);
            return res.status(500).send('Download failed');
        }
    });

    app.get('/public/visit/:id', async (req, res) => {
        try {
            const { id } = req.params;
            const nonce = typeof req.query.n === 'string' ? req.query.n : '';
            const { AccessCodes } = cds.entities('my.sms');

            const renderExpiredCard = (title, messageHtml) => `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <title>${title}</title>
                    <style>
                        body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                        .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #0070f2; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                        .icon { margin-bottom: 20px; }
                        h3 { margin: 0 0 0.5em; color: #0070f2; font-weight: 600; font-size: 24px; }
                        p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="icon">
                            <svg viewBox="64 64 896 896" focusable="false" width="48" height="48" fill="#0070f2" aria-hidden="true"><path d="M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372zM464 336a48 48 0 1096 0 48 48 0 10-96 0zm72 112h-48c-4.4 0-8 3.6-8 8v272c0 4.4 3.6 8 8 8h48c4.4 0 8-3.6 8-8V456c0-4.4-3.6-8-8-8z"></path></svg>
                        </div>
                        <h3>${title}</h3>
                        <p>${messageHtml}</p>
                    </div>
                </body>
                </html>
            `;

            const record = await cds.run(SELECT.one.from(AccessCodes).where({ ID: id }));

			console.log("record found status: ", !!record)
            if (!record) {
                return res.status(403).send(renderExpiredCard(
                    "Link Expired",
                    "This link has already been used and is no longer valid.<br>Please contact support@schwarz.de to request a new link."
                ));
            }

            if (!nonce || record.linkNonce !== nonce) {
                return res.status(403).send(renderExpiredCard(
                    "Invalid Link",
                    "This invitation link is invalid or has expired.<br>Please contact support@schwarz.de to request a new link."
                ));
            }

			// check if Link clicked more than 3 times
            if (record.visitCount >= 3) {
                return res.status(403).send(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <meta charset="utf-8">
                        <title>Link Expired</title>
                        <style>
                            body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                            .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #0070f2; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                            .icon { margin-bottom: 20px; }
                            h3 { margin: 0 0 0.5em; color: #0070f2; font-weight: 600; font-size: 24px; }
                            p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                        </style>
                    </head>
                    <body>
                        <div class="card">
                            <div class="icon">
                                <svg viewBox="64 64 896 896" focusable="false" width="48" height="48" fill="#0070f2" aria-hidden="true"><path d="M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372zM464 336a48 48 0 1096 0 48 48 0 10-96 0zm72 112h-48c-4.4 0-8 3.6-8 8v272c0 4.4 3.6 8 8 8h48c4.4 0 8-3.6 8-8V456c0-4.4-3.6-8-8-8z"></path></svg>
                            </div>
                            <h3>Link Expired</h3>
                            <p>This link has exceeded the maximum number of clicks.<br>Please contact support@schwarz.de to request a new Link.</p>
                        </div>
                    </body>
                    </html>
                `);
            }

            if (record.failedAttempts >= 3) {
                return res.status(403).send(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <meta charset="utf-8">
                        <title>Access Locked</title>
                        <style>
                            body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                            .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #ff4d4f; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                            .icon { margin-bottom: 20px; }
                            h3 { margin: 0 0 0.5em; color: #ff4d4f; font-weight: 600; font-size: 24px; }
                            p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                        </style>
                    </head>
                    <body>
                        <div class="card">
                            <div class="icon">
                                <svg viewBox="64 64 896 896" focusable="false" width="48" height="48" fill="#ff4d4f" aria-hidden="true"><path d="M512 304c-79.5 0-144 64.5-144 144v48h-16c-17.7 0-32 14.3-32 32v320c0 17.7 14.3 32 32 32h320c17.7 0 32-14.3 32-32V528c0-17.7-14.3-32-32-32h-16v-48c0-79.5-64.5-144-144-144zm96 192h-192v-48c0-53 43-96 96-96s96 43 96 96v48z"></path></svg>
                            </div>
                            <h3>Access Locked</h3>
                            <p>Maximum password attempts exceeded.<br>Please contact support to request a new link.</p>
                        </div>
                    </body>
                    </html>
                `);
            }

            await cds.run(UPDATE(AccessCodes).set({ visitCount: (record.visitCount || 0) + 1 }).where({ ID: id }));

            // Check if link expired
            if ((record.visitCount || 0) + 1 >= 3 && record.submissionID) {
                const { Submissions } = cds.entities('my.sms');
                await cds.run(UPDATE(Submissions).set({ status: 'Expired_Limit' }).where({ ID: record.submissionID, status: 'Sent' }));
            }
            
            const isLocal = !process.env.VCAP_APPLICATION;
            let portalUrl;
            if (isLocal) {
                portalUrl = "http://localhost:5174/";
            } else if (process.env.SUPPLIER_PORTAL_URL) {
                portalUrl = process.env.SUPPLIER_PORTAL_URL;
            } else {
                const host = req.headers.host || '';
                const portalHost = host.replace('schwarz-supplier-management-system-srv', 'supplier-portal-web');
                portalUrl = `https://${portalHost}/`;
            }

            const safePortalUrl = String(portalUrl).replace(/"/g, '&quot;');
            return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Supplier Portal</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #f0f2f5; }
    .shell { width: 100%; height: 100%; border: 0; }
  </style>
</head>
<body>
  <iframe class="shell" src="${safePortalUrl}" referrerpolicy="no-referrer"></iframe>
</body>
</html>`);
        } catch (err) {
            console.error("Visit tracking error:", err);
            res.status(500).send("System Error");
        }
    });
});

module.exports = cds.server;
