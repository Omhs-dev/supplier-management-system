require('dotenv').config();
const cds = require('@sap/cds');
const { sendInvite, verifyAccessCode, checkStaleInvites } = require('./handlers/supplier-handler');
const { createSubmission, formatSubmission, notifySubmission } = require('./handlers/submission-handler');
const { syncSuppliersToCsv } = require('./handlers/admin-handler');

module.exports = cds.service.impl(async function () {
    // Supplier Service Actions
this.on('sendInvite', sendInvite);
this.on('verifyAccessCode', verifyAccessCode);

    // Submission Logic
    this.on('CREATE', 'Submissions', createSubmission);

    this.after('READ', 'Submissions', formatSubmission);

    this.after('CREATE', 'Submissions', notifySubmission);

    // Admin Service Logic (Sync to CSV)
    if (this.name === 'AdminService') {
        this.after(['CREATE', 'UPDATE', 'DELETE'], 'Suppliers', async (data, req) => {
            await syncSuppliersToCsv(this);
        });
    }

    // Stale Request Monitor
    setInterval(checkStaleInvites, 20 * 1000); 
});
