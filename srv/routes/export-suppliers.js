const cds = require('@sap/cds');
const { Parser } = require('json2csv');
const Seven = require('node-7z');
const sevenBin = require('7zip-bin');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const router = require('express').Router();

router.post('/', async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) return res.status(400).send("Password required for encryption");

        try {
            fs.chmodSync(sevenBin.path7za, 0o755);
        } catch (_) {
            // ignore if chmod is not needed or not permitted
        }

        const { Suppliers } = cds.entities('my.sms');
        const suppliers = await cds.run(SELECT.from(Suppliers));
        
        const fields = ['ID', 'name', 'email'];
        const json2csvParser = new Parser({ fields });
        const csvData = json2csvParser.parse(suppliers);

        const tempId = uuidv4();
        // Adjust path to project root relative to srv/routes
        const tempDir = path.join(__dirname, '../../temp');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

        const csvPath = path.join(tempDir, `suppliers_${tempId}.csv`);
        const zipPath = path.join(tempDir, `suppliers_${tempId}.7z`);

        fs.writeFileSync(csvPath, csvData);

        const myStream = Seven.add(zipPath, csvPath, {
            password: password,
            $bin: sevenBin.path7za,
            recursive: true
        });

        myStream.on('end', () => {
            res.setHeader('Content-Type', 'application/x-7z-compressed');
            res.download(zipPath, 'suppliers_encrypted.7z', (err) => {
                if(fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
                if(fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
                if (err && !res.headersSent) {
                    res.status(500).send('Failed to download exported file');
                }
            });
        });

        myStream.on('error', (err) => {
            console.error("7z error:", err);
            res.status(500).send("Compression failed");
            if(fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
            if(fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
        });

    } catch (err) {
        console.error(err);
        res.status(500).send("Export failed");
    }
});

module.exports = router;
