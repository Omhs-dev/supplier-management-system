const cds = require('@sap/cds');
const { assertPdfUpload, validateItems } = require("../security/validate");
const { sha256 } = require("../utils/common");
const { sendSupplierConfirmation } = require("../utils/email");

async function createSubmission(req) {
    try {
        const authEmail = req.headers['x-supplier-email'];
        const authCode = req.headers['x-access-code'];
        const DbAccessCodes = cds.entities('my.sms').AccessCodes;
        const Submissions = cds.entities('my.sms').Submissions;
        const SubmissionItems = cds.entities('my.sms').SubmissionItems;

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

        const supplierName = authRecord.supplierName; 
        const cleanedItems = validateItems(req.data.items);
        if (!cleanedItems || cleanedItems.length === 0) {
            return req.reject(400, "No valid items provided for submission.");
        }

        const hasFileMeta = !!(req.data.fileName || req.data.mediaType);
        const hasFileContent = !!req.data.content;
        if (hasFileMeta && !hasFileContent) {
            return req.reject(400, "Uploaded file is still processing. Please wait a moment and submit again.");
        }

        const rawContent = req.data.content;
        const rawType = rawContent === null ? 'null' : typeof rawContent;
        const rawCtor = rawContent && rawContent.constructor ? rawContent.constructor.name : '-';
        const rawLen = Buffer.isBuffer(rawContent)
            ? rawContent.length
            : (typeof rawContent === 'string' ? rawContent.length : '-');
        console.log(`[Upload] Raw content type: ${rawType}, ctor: ${rawCtor}, len: ${rawLen}`);
        
        // file checks
        const { fileName, mediaType, base64, buffer } = await assertPdfUpload({
            fileName: req.data.fileName,
            mediaType: req.data.mediaType,
            contentBase64: req.data.content
        });

        console.log(`[Upload] Processing file upload for Submission ID: ${req.data.ID || 'new'}`);
        console.log(`[Upload] FileName: ${fileName}, MediaType: ${mediaType}`);
        console.log(`[Upload] Base64 Length (pre-db): ${base64 ? base64.length : 0}`);
        console.log(`[Upload] Buffer Length (pre-db): ${buffer ? buffer.length : 0}`);

        // overwrite normalized/validated fields
        req.data.supplierName = supplierName;
        req.data.items = cleanedItems;

        req.data.fileName = fileName;
        req.data.mediaType = mediaType;
        // Don't overwrite req.data.content with string, keep it clean or use separate vars
        req.data.contentBase64 = base64;

        req.data.submissionDate = new Date().toISOString();
        req.data.status = 'Submitted';

        if (!req.data.ID) {
            req.data.ID = cds.utils.uuid();
        }

        // Correctly link to existing submission if available
        if (authRecord.submissionID) {
            // Delete the placeholder "Sent" record first to replace it or update it.
            // Deleting allows us to cleanly re-insert with the new items (Composition).
            // Since this runs in a transaction, if insert fails, delete is rolled back.
            await DELETE.from(Submissions).where({ ID: authRecord.submissionID });
            req.data.ID = authRecord.submissionID;
        }

        const submissionId = req.data.ID;
        const submissionEntry = {
            ID: submissionId,
            supplierName: req.data.supplierName,
            submissionDate: req.data.submissionDate,
            status: req.data.status,
            userTimeZone: req.data.userTimeZone,
            fileName: req.data.fileName,
            mediaType: req.data.mediaType,
            content: buffer || null,
            contentBase64: req.data.contentBase64 || null
        };

        await INSERT.into(Submissions).entries(submissionEntry);

        if (cleanedItems.length > 0) {
            const itemEntries = cleanedItems.map((item) => ({
                ID: item.ID || cds.utils.uuid(),
                parent_ID: submissionId,
                goodsName: item.goodsName,
                quantity: item.quantity,
                unit: item.unit
            }));
            await INSERT.into(SubmissionItems).entries(itemEntries);
        }
        
        // Check if the supplier already has a submission in the system

        const supplierEmail = req.headers['x-supplier-email'];
        if (supplierEmail) {
            try {
                await sendSupplierConfirmation(supplierEmail, req.data.supplierName, req.data.fileName, req.data.items ? req.data.items.length : 0);
            } catch (error) {
                console.error("❌ Failed to send confirmation email:", error);
            }
        }

        await DELETE.from(DbAccessCodes).where({ email: req.headers['x-supplier-email'] });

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

module.exports = { createSubmission, formatSubmission };