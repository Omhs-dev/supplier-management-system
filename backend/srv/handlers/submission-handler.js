const cds = require('@sap/cds');
const { assertPdfUpload, validateItems } = require("../security/validate");
const { sha256 } = require("../utils/common");
const { sendVendorConfirmation, sendAdminNotification } = require("../utils/email");

async function createSubmission(req) {
    try {
        const authEmail = req.headers['x-vendor-email'];
        const authCode = req.headers['x-access-code'];
        const DbAccessCodes = cds.entities('my.grconfirmation').AccessCodes;
        const Submissions = cds.entities('my.grconfirmation').Submissions;

        if (!authEmail || !authCode) {
            return req.reject(401, "Missing authentication headers");
        }

        const hashedCode = sha256(authCode);
        const authRecord = await SELECT.one.from(DbAccessCodes).where({ email: authEmail, code: hashedCode });

        if (!authRecord) return req.reject(403, "Invalid credentials or code");

        // Check Expiry
        const now = new Date();
        const created = new Date(authRecord.createdAt);
        if ((now - created) > 1000 * 60 * 10) return req.reject(403, "Access code expired");

        // Check Session Timeout
        if (!authRecord.verifiedAt) {
            return req.reject(403, "Session invalid. Please verify code again.");
        }

        const verifiedTime = new Date(authRecord.verifiedAt);
        if ((now - verifiedTime) > 60 * 1000 * 10) {
            return req.reject(403, "Session timed out. Please verify again.");
        }

        const vendorName = authRecord.vendorName; 
        const cleanedItems = validateItems(req.data.items);

        // file checks
        const { fileName, mediaType, buffer } = assertPdfUpload({
            fileName: req.data.fileName,
            mediaType: req.data.mediaType,
            contentBase64: req.data.content
        });

        // overwrite normalized/validated fields
        req.data.vendorName = vendorName;
        req.data.items = cleanedItems;

        req.data.fileName = fileName;
        req.data.mediaType = mediaType;
        req.data.content = buffer;

        req.data.submissionDate = new Date().toISOString();
        req.data.status = 'Submitted';

        if (authRecord.submissionID) {
            const { items, ...scalarData } = req.data;
            
            await UPDATE(Submissions)
                .set(scalarData)
                .where({ ID: authRecord.submissionID });
            
            if (items && items.length > 0) {
                 const SubmissionItems = cds.entities('my.grconfirmation').SubmissionItems;
                 const itemsToInsert = items.map(item => ({
                     ...item,
                     ID: cds.utils.uuid(),
                     parent_ID: authRecord.submissionID
                 }));
                 await INSERT.into(SubmissionItems).entries(itemsToInsert);
            }

            req.data.ID = authRecord.submissionID;
        } else {
            await INSERT.into(Submissions).entries(req.data);
        }

        const vendorEmail = req.headers['x-vendor-email'];
        if (vendorEmail) {
            try {
                await sendVendorConfirmation(vendorEmail, req.data.vendorName, req.data.fileName, req.data.items ? req.data.items.length : 0);
            } catch (error) {
                console.error("❌ Failed to send confirmation email:", error);
            }
        }

        await DELETE.from(DbAccessCodes).where({ email: req.headers['x-vendor-email'] });

        return req.data;
    } catch (e) {
        return req.reject(e.statusCode || 400, e.message);
    }
}

async function formatSubmission(results) {
    const records = Array.isArray(results) ? results : [results];
    for (const each of records) {
        if (each.content && Buffer.isBuffer(each.content)) {
            each.content = each.content.toString('base64');
        }
    }
}

async function notifySubmission(results) {
    const submission = Array.isArray(results) ? results[0] : results;
    if (!submission || !submission.ID) return;

    try {
        await sendAdminNotification(submission);
    } catch (error) { console.error('[E-Mail Server] Failed:', error.message); }
}

module.exports = { createSubmission, formatSubmission, notifySubmission };