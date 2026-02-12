const cds = require('@sap/cds');
const multer = require('multer');
const csvParse = require('csv-parser');
const fs = require('fs');
const path = require('path');
const Seven = require('node-7z');
const sevenBin = require('7zip-bin');
const { v4: uuidv4 } = require('uuid');
const router = require('express').Router();

const upload = multer({ dest: 'uploads/' });

function extractSevenZip(archivePath, outputDir, password) {
    return new Promise((resolve, reject) => {
        const stream = Seven.extractFull(archivePath, outputDir, {
            password,
            $bin: sevenBin.path7za,
            recursive: true
        });
        stream.on('end', resolve);
        stream.on('error', reject);
    });
}

function parseCsvFile(filePath) {
    return new Promise((resolve, reject) => {
        const results = [];
        fs.createReadStream(filePath)
            .pipe(csvParse())
            .on('data', (data) => results.push(data))
            .on('end', () => resolve(results))
            .on('error', reject);
    });
}

function safeCleanup(fileOrDir) {
    try {
        if (fs.existsSync(fileOrDir)) {
            fs.rmSync(fileOrDir, { recursive: true, force: true });
        }
    } catch (_) {
        // ignore cleanup errors
    }
}

router.post('/', upload.single('file'), async (req, res) => {
    let extractDir = null;
    try {
        if (!req.file) return res.status(400).send('No file uploaded');
        const password = req.body?.password;
        if (!password) {
            safeCleanup(req.file.path);
            return res.status(400).send('Password is required for importing 7z file');
        }

        if (!req.file.originalname?.toLowerCase().endsWith('.7z')) {
            safeCleanup(req.file.path);
            return res.status(400).send('Only .7z file is supported for import');
        }

        try {
            fs.chmodSync(sevenBin.path7za, 0o755);
        } catch (_) {
            // ignore if chmod is not needed or not permitted
        }

        extractDir = path.join('uploads', `extract-${uuidv4()}`);
        fs.mkdirSync(extractDir, { recursive: true });

        await extractSevenZip(req.file.path, extractDir, password);

        const extractedFiles = fs.readdirSync(extractDir);
        const csvFile = extractedFiles.find(file => file.toLowerCase().endsWith('.csv'));
        if (!csvFile) {
            safeCleanup(req.file.path);
            safeCleanup(extractDir);
            return res.status(400).send('No CSV file found inside the 7z archive');
        }

        const csvPath = path.join(extractDir, csvFile);
        const results = await parseCsvFile(csvPath);

        const { Suppliers } = cds.entities('my.sms');
        await cds.tx(req, async (tx) => {
            for (const row of results) {
                if (row.name && row.email) {
                    const id = row.ID || uuidv4();
                    const exists = await tx.run(SELECT.one.from(Suppliers).where({ ID: id }));
                    if (exists) {
                        await tx.run(UPDATE(Suppliers).set({ name: row.name, email: row.email }).where({ ID: id }));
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

        safeCleanup(req.file.path);
        safeCleanup(extractDir);
        res.json({ message: `Successfully imported ${results.length} suppliers.` });

    } catch (err) {
        console.error(err);
        safeCleanup(req.file?.path);
        if (extractDir) safeCleanup(extractDir);
        if (String(err?.message || '').toLowerCase().includes('wrong password')) {
            return res.status(400).send('Invalid password for 7z file');
        }
        if (String(err?.message || '').includes('Can not open encrypted archive')) {
            return res.status(400).send('Invalid password for 7z file');
        }
        res.status(500).send('Import failed');
    }
});

module.exports = router;
