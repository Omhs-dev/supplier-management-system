const cds = require('@sap/cds');
const multer = require('multer');
const csvParse = require('csv-parser');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const router = require('express').Router();

const upload = multer({ dest: 'uploads/' });

router.post('/', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).send('No file uploaded');

        const results = [];
        fs.createReadStream(req.file.path)
            .pipe(csvParse())
            .on('data', (data) => results.push(data))
            .on('end', async () => {
                const { Suppliers } = cds.entities('my.sms');
                
                try {
                    await cds.tx(req, async (tx) => {
                        for (const row of results) {
                            if (row.name && row.email) {
                                const id = row.ID || uuidv4();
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
                    if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
                }
            });

    } catch (err) {
        console.error(err);
        res.status(500).send('Import failed');
    }
});

module.exports = router;
