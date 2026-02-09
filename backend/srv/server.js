// srv/server.js
require('dotenv').config();
const cds = require('@sap/cds');
const express = require('express');

cds.on('bootstrap', (app) => {

    app.use(express.json({ limit: '10mb' }));
    app.use(express.text({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    app.get('/public/visit/:id', async (req, res) => {
        try {
            const { id } = req.params;
            const { AccessCodes } = cds.entities('my.grconfirmation');
            

            const record = await cds.run(SELECT.one.from(AccessCodes).where({ ID: id }));

			console.log("record found status: ", !!record)
            if (!record) {
                return res.status(404).send("Link invalid or expired.");
            }

			// console.log("visit counted 1: ", record.visitCount)
            if (record.visitCount >= 3) {
                return res.status(403).send(`
                    <html>
                        <body style="font-family: Arial; text-align: center; padding-top: 50px;">
                            <h1 style="color: #0070f2;">Link Expired</h1>
                            <p>Please request a new Link.</p>
                        </body>
                    </html>
                `);
            }

            await cds.run(UPDATE(AccessCodes).set({ visitCount: (record.visitCount || 0) + 1 }).where({ ID: id }));

            // Check if link expired
            if ((record.visitCount || 0) + 1 >= 3 && record.submissionID) {
                const { Submissions } = cds.entities('my.grconfirmation');
                // Only mark as Expired if it hasn't been submitted yet (still 'Sent')
                await cds.run(UPDATE(Submissions).set({ status: 'Expired' }).where({ ID: record.submissionID, status: 'Sent' }));
            }
            res.redirect("http://localhost:5174/vendor-portal/index.html");

        } catch (err) {
            console.error("Visit tracking error:", err);
            res.status(500).send("System Error");
        }
    });
});

module.exports = cds.server;