const cds = require('@sap/cds');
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

    let vendorEmail, vendorName, accessCode, visitCount;

    try {
        vendorEmail = assertEmail(req.data.vendorEmail);
        vendorName = assertPlainText(req.data.vendorName, 100, "vendorName");
        accessCode = assertAccessCode(req.data.accessCode);
        visitCount = req.data.visitCount;
    } catch (e) {
         // 5 bad/min => 15m block
        inviteFailures.noteFailure(`sendInvite:${ip}`, 5, 60_000, 15 * 60_000);
        return reject(req, e.statusCode || 400, e.message);
    }

    const safeName = escapeHtml(vendorName);
    const safeCode = escapeHtml(accessCode);

    try {
        const DbAccessCodes = cds.entities('my.grconfirmation').AccessCodes;
        const Submissions = cds.entities('my.grconfirmation').Submissions;
        const newID = cds.utils.uuid();
        const submissionID = cds.utils.uuid();
        const trackingUrl = `http://localhost:4004/public/visit/${newID}`;

        const oldCodes = await SELECT.from(DbAccessCodes).where({ email: vendorEmail });
        for (const old of oldCodes) {
            if (old.submissionID) {
                await DELETE.from(Submissions).where({ ID: old.submissionID, status: 'Sent' });
            }
        }

        await DELETE.from(DbAccessCodes).where({ email: vendorEmail });
        await DELETE.from(DbAccessCodes).where({ visitCount: visitCount });

        await INSERT.into(Submissions).entries({
            ID: submissionID,
            vendorName: vendorName,
            submissionDate: new Date().toISOString(),
            status: 'Sent'
        });

        await INSERT.into(DbAccessCodes).entries({
            ID: newID,
            email: vendorEmail,
            code: sha256(accessCode),
            vendorName: vendorName,
            createdAt: new Date().toISOString(),
            visitCount: 0,
            submissionID: submissionID
        });

        await sendInviteEmails(vendorEmail, safeName, safeCode, trackingUrl);
        return "Two emails sent & Old codes invalidated!";

    } catch (error) {
        console.error("❌ SendInvite Error:", error);
        req.error(500, "Failed to send E-Mails: " + error.message);
    }
}

async function verifyAccessCode(req) {
    const ip = getIp(req);

    // 1. Rate Limiting (5 tries per minute)
    const lim = inviteLimiter.allow(`verify:${ip}`, 5, 60_000); 
    if (!lim.ok) return reject(req, 429, "Too many attempts. Please wait.");
    
    let { email, code } = req.data;
    email = email ? email.trim() : '';
    code = code ? code.trim() : '';

    const hashedCode = sha256(code);
    const DbAccessCodes = cds.entities('my.grconfirmation').AccessCodes;
    const record = await SELECT.one.from(DbAccessCodes).where({ email: email, code: hashedCode }); // Match hash

    if (record) {
        const now = new Date();
        const created = new Date(record.createdAt);
        const isExpired = (now - created) > 1000 * 60 * 4; // 1 min (though comment says 1 min, code says 4?) - kept logic as is

        if (isExpired) {
            return JSON.stringify({ valid: false, error: "Code expired" });
        }

        // Update verifiedAt timestamp to start the 15-minute session timer
        await UPDATE(DbAccessCodes).set({ verifiedAt: new Date().toISOString() }).where({ ID: record.ID });

        return JSON.stringify({ 
            valid: true, 
            vendorName: record.vendorName 
        });
    } else {
        return JSON.stringify({ valid: false });
    }
}

async function checkStaleInvites() {
    console.log("[Monitor] Checking for stale vendor invites...");
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - (5 * 60 * 1000)); // Logic in original was 5 mins (24h ??) kept per original
    
    try {
        const DbAccessCodes = cds.entities('my.grconfirmation').AccessCodes;
        // Find codes created > 24h ago AND not yet notified
        const staleInvites = await SELECT.from(DbAccessCodes).where({
            createdAt: { '<': twentyFourHoursAgo.toISOString() },
            adminNotified: false
        });

        if (staleInvites.length > 0) {
            console.log(`[Monitor] Found ${staleInvites.length} stale invites.`);

            const vendorListHtml = staleInvites.map(v => 
                `<li><strong>${escapeHtml(v.vendorName)}</strong> (${escapeHtml(v.email)}) - Sent: ${new Date(v.createdAt).toLocaleString()}</li>`
            ).join('');

            const adminLink = "http://localhost:5173/admin-portal/index.html"; 

            await sendStaleInviteAlert(staleInvites.length, vendorListHtml, adminLink);

            const idsToObject = staleInvites.map(v => v.ID);
            await UPDATE(DbAccessCodes).set({ adminNotified: true }).where({ ID: { in: idsToObject } });
            
            console.log(`[Monitor] Notification sent for ${idsToObject.length} vendors.`);
        } else {
            console.log("[Monitor] No stale invites found.");
        }

    } catch (error) {
        console.error("[Monitor] Error checking stale invites:", error);
    }
}

module.exports = {
   sendInvite,
   verifyAccessCode,
   checkStaleInvites
};