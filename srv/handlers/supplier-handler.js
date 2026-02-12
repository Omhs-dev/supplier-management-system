const cds = require('@sap/cds');
const crypto = require('crypto');
const { assertEmail, assertPlainText, assertAccessCode, escapeHtml } = require("../security/validate");
const { SlidingWindowLimiter, FailureBlocker } = require("../security/abuse");
const { getIp, reject, sha256 } = require("../utils/common");
const { sendInviteEmails, sendStaleInviteAlert } = require("../utils/email");

const inviteLimiter = new SlidingWindowLimiter();
const inviteFailures = new FailureBlocker();

async function sendInvite(req) {
    const ip = getIp(req);
    const blockedUntil = inviteFailures.isBlocked(`sendInvite:${ip}`);
    if (blockedUntil) return reject(req, 429, "Too many failed attempts. Try again later.");

    const lim = inviteLimiter.allow(`sendInvite:${ip}`, 10, 60_000); // 10/min per IP
    if (!lim.ok) return reject(req, 429, "Too many requests. Slow down.");

    let supplierEmail, supplierName, accessCode, visitCount;

    try {
        supplierEmail = assertEmail(req.data.supplierEmail);
        supplierName = assertPlainText(req.data.supplierName, 100, "supplierName");
        accessCode = assertAccessCode(req.data.accessCode);
        visitCount = req.data.visitCount;
    } catch (e) {
         // 5 bad/min => 15m block
        inviteFailures.noteFailure(`sendInvite:${ip}`, 5, 60_000, 15 * 60_000);
        return reject(req, e.statusCode || 400, e.message);
    }

    const safeName = escapeHtml(supplierName);
    const safeCode = escapeHtml(accessCode);

    try {
        const DbAccessCodes = cds.entities('my.sms').AccessCodes;
        const Submissions = cds.entities('my.sms').Submissions;
        const newID = cds.utils.uuid();
        const submissionID = cds.utils.uuid();
        const linkNonce = crypto.randomBytes(16).toString('hex');
        
        // Dynamic URL generation for Local vs Cloud
        const isLocal = !process.env.VCAP_APPLICATION;
        // In local, backend is 4004. In cloud, use the APP_URI or default to request host if possible
        const baseUrl = isLocal ? 'http://localhost:4004' : `https://${req.headers.host}`; 
        const trackingUrl = `${baseUrl}/public/visit/${newID}?n=${encodeURIComponent(linkNonce)}`;

        const oldCodes = await SELECT.from(DbAccessCodes).where({ email: supplierEmail });
        for (const old of oldCodes) {
            if (old.submissionID) {
                await DELETE.from(Submissions).where({ ID: old.submissionID, status: 'Sent' });
            }
        }

        await DELETE.from(DbAccessCodes).where({ email: supplierEmail });
        await DELETE.from(DbAccessCodes).where({ visitCount: visitCount });

        await INSERT.into(Submissions).entries({
            ID: submissionID,
            supplierName: supplierName,
            submissionDate: new Date().toISOString(),
            status: 'Sent'
        });

        await INSERT.into(DbAccessCodes).entries({
            ID: newID,
            email: supplierEmail,
            code: sha256(accessCode),
            linkNonce,
            supplierName: supplierName,
            createdAt: new Date().toISOString(),
            visitCount: 0,
            submissionID: submissionID
        });

        await sendInviteEmails(supplierEmail, safeName, safeCode, trackingUrl);
        return "Invite sent";

    } catch (error) {
        const message = String(error?.message || "");
        console.error("❌ SendInvite Error:", {
            code: error?.code,
            responseCode: error?.responseCode,
            message,
            stack: error?.stack
        });

        if (error?.statusCode && Number.isInteger(error.statusCode)) {
            return reject(req, error.statusCode, message || "Send invite failed");
        }

        if (error?.responseCode === 550 || error?.responseCode === 553 || /recipient|mailbox unavailable|user unknown/i.test(message)) {
            return reject(req, 400, "Recipient email address was rejected by mail server");
        }

        if (error?.code === 'EAUTH' || /invalid login|authentication failed/i.test(message)) {
            return reject(req, 502, "Email service authentication failed");
        }

        if (error?.code === 'ECONNECTION' || error?.code === 'ETIMEDOUT' || error?.code === 'ESOCKET') {
            return reject(req, 503, "Email service is temporarily unavailable");
        }

        return reject(req, 500, "Send invite failed");
    }
}

async function verifyAccessCode(req) {
    const ip = getIp(req);

    const lim = inviteLimiter.allow(`verify:${ip}`, 5, 60_000); 
    if (!lim.ok) return reject(req, 429, "Too many attempts. Please wait.");

    let { email, code, token } = req.data;
    email = email ? email.trim() : '';
    code = code ? code.trim() : '';
    token = token ? token.trim() : '';

    const DbAccessCodes = cds.entities('my.sms').AccessCodes;
    const DbSubmissions = cds.entities('my.sms').Submissions;

    // First check if token (ID) exists
    const record = await SELECT.one.from(DbAccessCodes).where({ ID: token });

    if (!record) {
        return JSON.stringify({ valid: false, error: "Invalid Link Token" });
    }

    // Verify email matches the token
    if (record.email !== email) {
        return JSON.stringify({ valid: false, error: "Email does not match the link token" });
    }

    if ((record.failedAttempts || 0) >= 3) {
        return JSON.stringify({ valid: false, error: "Access locked due to too many failed attempts." });
    }

    const hashedCode = sha256(code);

    if (record.code === hashedCode) {
        const now = new Date();
        const created = new Date(record.createdAt);
        const isExpired = (now - created) > 1000 * 60 * 4; 

        if (isExpired) {
            return JSON.stringify({ valid: false, error: "Code expired" });
        }

        await UPDATE(DbAccessCodes).set({ verifiedAt: new Date().toISOString() }).where({ ID: record.ID });

        return JSON.stringify({ 
            valid: true, 
            supplierName: record.supplierName 
        });
    } else {
        // Failure case - Increment attempts
        const newCount = (record.failedAttempts || 0) + 1;
        await UPDATE(DbAccessCodes).set({ failedAttempts: newCount }).where({ ID: record.ID });

        if (newCount >= 3) {
             // Lock associated submission
            if (record.submissionID) {
                await UPDATE(DbSubmissions).set({ status: 'Expired_Block' }).where({ ID: record.submissionID, status: 'Sent' });
            }
            return JSON.stringify({ valid: false, error: "Maximum attempts reached. Link invalid.", status: "LOCKED" });
        }

        return JSON.stringify({ valid: false, error: "Invalid Code" });
    }
}

async function checkStaleInvites() {
    console.log("[Monitor] Checking for stale supplier invites...");
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - (5 * 60 * 1000));

    try {
        // Use string reference for robustness
        const staleInvites = await SELECT.from('my.sms.AccessCodes').where({
            createdAt: { '<': twentyFourHoursAgo.toISOString() },
            adminNotified: false
        });

        if (staleInvites.length > 0) {
            console.log(`[Monitor] Found ${staleInvites.length} stale invites.`);

            const supplierListHtml = staleInvites.map(v => 
                `<li><strong>${escapeHtml(v.supplierName)}</strong> (${escapeHtml(v.email)}) - Sent: ${new Date(v.createdAt).toLocaleString()}</li>`
            ).join('');

            const adminLink = "http://localhost:5173/admin-portal/index.html"; 

            await sendStaleInviteAlert(staleInvites.length, supplierListHtml, adminLink);

            const idsToObject = staleInvites.map(v => v.ID);
            await UPDATE('my.sms.AccessCodes').set({ adminNotified: true }).where({ ID: { in: idsToObject } });
            
            console.log(`[Monitor] Notification sent for ${idsToObject.length} suppliers.`);
        } else {
            console.log("[Monitor] No stale invites found.");
        }
    } catch (error) {
        console.error("[Monitor] Error checking stale invites:", error);
    }
}

async function validateToken(req) {
    const { token } = req.data;
    if (!token) return reject(req, 400, "Missing token");

    try {
        const { AccessCodes } = cds.entities('my.sms');
        const record = await SELECT.one.from(AccessCodes).where({ ID: token });

        if (!record) {
            return reject(req, 404, "Invalid token");
        }
        
        const now = new Date();
        const created = new Date(record.createdAt);
        if ((now - created) > 1000 * 60 * 60 * 24) { // 24h
             return reject(req, 403, "Token expired");
        }

        if (record.visitCount >= 3) {
             return reject(req, 403, "Token usage limit exceeded");
        }

        return true;
    } catch (error) {
        console.error("ValidateToken Error:", error);
        return reject(req, 500, "Validation check failed");
    }
}

module.exports = {
	sendInvite,
	verifyAccessCode,
    validateToken,
	checkStaleInvites
};
