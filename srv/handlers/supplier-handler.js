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
        
        // Dynamic URL generation for Local vs Cloud
        const isLocal = !process.env.VCAP_APPLICATION;
        // In local, backend is 4004. In cloud, use the APP_URI or default to request host if possible
        const baseUrl = isLocal ? 'http://localhost:4004' : `https://${req.headers.host}`; 
        const trackingUrl = `${baseUrl}/public/visit/${newID}`;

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
            supplierName: supplierName,
            createdAt: new Date().toISOString(),
            visitCount: 0,
            submissionID: submissionID
        });

        await sendInviteEmails(supplierEmail, safeName, safeCode, trackingUrl);
        return "Two emails sent & Old codes invalidated!";

    } catch (error) {
        console.error("❌ SendInvite Error:", error);
        req.error(500, "Failure: " + error.message);
    }
}

async function verifyAccessCode(req) {
    const ip = getIp(req);

    const lim = inviteLimiter.allow(`verify:${ip}`, 5, 60_000); 
    if (!lim.ok) return reject(req, 429, "Too many attempts. Please wait.");
    
    let { email, code } = req.data;
    email = email ? email.trim() : '';
    code = code ? code.trim() : '';

    const DbAccessCodes = cds.entities('my.sms').AccessCodes;
    const DbSubmissions = cds.entities('my.sms').Submissions;

    const record = await SELECT.one.from(DbAccessCodes).where({ email: email });

    if (!record) {
        return JSON.stringify({ valid: false, error: "Invalid Email or Code" });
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
        const MyEntities = cds.entities('my.sms');
        console.log("Entities in my.sms:", Object.keys(MyEntities || {}));
        const DbAccessCodes = MyEntities.AccessCodes;

        if (!DbAccessCodes) {
            console.error("CRITICAL: AccessCodes entity not found in my.sms!");
            return;
        }

        // Find codes created > 24h ago AND not yet notified
        const staleInvites = await SELECT.from(DbAccessCodes).where({
        // Use string reference for robustness
        // const staleInvites = await SELECT.from('my.sms.AccessCodes').where({
        //     createdAt: { '<': twentyFourHoursAgo.toISOString() },
        //     adminNotified: false
        // });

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

module.exports = {
	sendInvite,
	verifyAccessCode,
	checkStaleInvites
};
