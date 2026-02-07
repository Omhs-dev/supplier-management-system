require('dotenv').config();
const cds = require('@sap/cds');
const nodemailer = require('nodemailer');
const { Readable } = require('stream');
const crypto = require("crypto");

const {
	assertEmail, assertPlainText, assertAccessCode, escapeHtml,
	assertPdfUpload, validateItems
} = require("./security/validate");
const { SlidingWindowLimiter, FailureBlocker } = require("./security/abuse");

const inviteLimiter = new SlidingWindowLimiter();
const inviteFailures = new FailureBlocker();

function getIp(req) {
	const r = req._?.req;
	return r?.ip || r?.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || r?.socket?.remoteAddress || "unknown";
}

function reject(req, status, message) {
	return req.reject(status, message);
}

function sha256(str) { 
	return crypto.createHash('sha256').update(str).digest('hex'); 
}

module.exports = cds.service.impl(async function () {
	const { Submissions, AccessCodes } = this.entities;
    const MyEntities = cds.entities('my.grconfirmation');
    const DbAccessCodes = MyEntities.AccessCodes;

	const gmailUser = process.env.GMAIL_USER;
	const gmailPass = process.env.GMAIL_PASS;
	const testEMAIL = process.env.TEST_EMAIL;

	const transporter = nodemailer.createTransport({
		service: 'gmail',
		auth: {
			user: gmailUser,
			pass: gmailPass
		}
	});

	this.on('sendInvite', async (req) => {
		const ip = getIp(req);
		const blockedUntil = inviteFailures.isBlocked(`sendInvite:${ip}`);
		if (blockedUntil) return reject(req, 429, "Too many failed attempts. Try again later.");

		const lim = inviteLimiter.allow(`sendInvite:${ip}`, 10, 60_000); // 10/min per IP
		if (!lim.ok) return reject(req, 429, "Too many requests. Slow down.");

		let vendorEmail, vendorName, accessCode;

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
            const newID = cds.utils.uuid();
            const trackingUrl = `http://localhost:4004/public/visit/${newID}`;

			await DELETE.from(DbAccessCodes).where({ email: vendorEmail });
			await DELETE.from(DbAccessCodes).where({ visitCount: visitCount });

			await INSERT.into(DbAccessCodes).entries({
				ID: newID,
				email: vendorEmail,
				code: sha256(accessCode),
				// in case we want the unhashed code
				// code: accessCode,
				vendorName: vendorName,
				createdAt: new Date().toISOString(),
                visitCount: 0
			});

			const mailOptionsLink = {
				from: `"SAP CAP System" <${gmailUser}>`,
				to: vendorEmail,
				subject: `[Step 1/2] Action Required: Upload GR Confirmation`,
				html: `
                    <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                        <h2 style="color: #0070f2;">GR Confirmation Request</h2>
                        <p>Dear ${safeName},</p>
                        <p>Please click the link below to access the upload portal.</p>
                        <p style="text-align: center; margin: 30px 0;">
                            <a href="${trackingUrl}" style="background-color: #0070f2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; font-size: 16px;">
                                👉 Open Upload Portal
                            </a>
                        </p>
                        <div style="background: #fffbe6; border: 1px solid #ffe58f; padding: 10px; border-radius: 4px; color: #d46b08;">
                            <strong>🔒 Security Notice:</strong><br/>
                            For security reasons, the <strong>Access Code</strong> required to login has been sent to you in a <strong>separate email</strong>.
                        </div>
                    </div>
                `
			};

			const mailOptionsCode = {
				from: `"SAP CAP Security" <${gmailUser}>`,
				to: vendorEmail,
				subject: `[Step 2/2] Your Security Access Code`,
				html: `
                    <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                        <h3 style="color: #333;">Security Access Code</h3>
                        <p>Dear ${safeName},</p>
                        <p>Please use the following code to access the GR Upload Portal (link sent in previous email):</p>
                        <div style="background: #f4f4f4; padding: 15px; border-radius: 5px; margin: 20px 0; text-align: center; border-left: 5px solid #52c41a;">
                            <p style="margin: 0; color: #666; font-size: 12px; text-transform: uppercase;">Access Code</p>
                            <h1 style="margin: 5px 0; letter-spacing: 8px; color: #333; font-family: 'Courier New', monospace;">${safeCode}</h1>
                        </div>
                        <p style="font-size: 12px; color: #999;">Do not share this code with anyone.</p>
                    </div>
                `
			};

			await transporter.sendMail(mailOptionsLink);
			await transporter.sendMail(mailOptionsCode);
			return "Two emails sent & Old codes invalidated!";

		} catch (error) {
			console.error("❌ SendInvite Error:", error);
			req.error(500, "Failed to send E-Mails: " + error.message);
		}
	});

	this.on('verifyAccessCode', async (req) => {
		const ip = getIp(req);

        // 1. Rate Limiting (5 tries per minute)
        const lim = inviteLimiter.allow(`verify:${ip}`, 5, 60_000); 
        if (!lim.ok) return reject(req, 429, "Too many attempts. Please wait.");
		
		let { email, code } = req.data;
		email = email ? email.trim() : '';
		code = code ? code.trim() : '';

		const hashedCode = sha256(code);
    	const record = await SELECT.one.from(DbAccessCodes).where({ email: email, code: hashedCode }); // Match hash

        if (record) {
            const now = new Date();
            const created = new Date(record.createdAt);
            const isExpired = (now - created) > 1000 * 60 * 4; // 1 min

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
	});

	this.on("CREATE", "Submissions", async (req) => {
		console.log("request: ", req)
		try {
			const authEmail = req.headers['x-vendor-email'];
			const authCode = req.headers['x-access-code'];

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
		} catch (e) {
			return req.reject(e.statusCode || 400, e.message);
		}

		await INSERT.into(Submissions).entries(req.data);

		await DELETE.from(DbAccessCodes).where({ email: req.headers['x-vendor-email'] });

		return req.data;
	});

	this.after('READ', 'Submissions', (results) => {
		const records = Array.isArray(results) ? results : [results];
		for (const each of records) {
			if (each.content && Buffer.isBuffer(each.content)) {
				each.content = each.content.toString('base64');
			}
		}
	});

	this.after('CREATE', 'Submissions', async (results) => {
		const submission = Array.isArray(results) ? results[0] : results;
		if (!submission || !submission.ID) return;

		const mailOptions = {
			from: `"SAP Admin System" <${gmailUser}>`,
			to: testEMAIL,
			subject: `[Submission Received] ID: ${submission.ID.substring(0, 8)}`,
			text: `Dear ${submission.vendorName},\n\nWe received your file: ${submission.fileName}.\n\nThank you!`
		};
		try {
			await transporter.sendMail(mailOptions);
		} catch (error) { console.error('[E-Mail Server] Failed:', error.message); }
	});

    // ---------------------------------------------------------
    // Stale Request Monitor (Runs every 1 hour)
    // ---------------------------------------------------------
    setInterval(async () => {
        console.log("[Monitor] Checking for stale vendor invites...");
        const now = new Date();
        const twentyFourHoursAgo = new Date(now.getTime() - (5 * 60 * 1000));
        
        try {
            // Find codes created > 24h ago AND not yet notified
            const staleInvites = await SELECT.from(DbAccessCodes).where({
                createdAt: { '<': twentyFourHoursAgo.toISOString() },
                adminNotified: false
            });

			console.log("staleeeeee: ", staleInvites)

            if (staleInvites.length > 0) {
                console.log(`[Monitor] Found ${staleInvites.length} stale invites.`);

                const vendorListHtml = staleInvites.map(v => 
                    `<li><strong>${escapeHtml(v.vendorName)}</strong> (${escapeHtml(v.email)}) - Sent: ${new Date(v.createdAt).toLocaleString()}</li>`
                ).join('');

                const adminLink = "http://localhost:5173/admin-portal/index.html"; 

                const mailOptionsNotify = {
                    from: `"SAP Monitor" <${gmailUser}>`,
                    to: testEMAIL, // Notify Admin
                    subject: `[Alert] ${staleInvites.length} Vendor(s) Pending > 24 Hours`,
                    html: `
                        <div style="font-family: Arial, sans-serif; padding: 20px;">
                            <h2 style="color: #d46b08;">⚠️ Stale Invite Alert</h2>
                            <p>The following vendors have not submitted their GR confirmation within 24 hours:</p>
                            <ul>
                                ${vendorListHtml}
                            </ul>
                            <p>
                                <a href="${adminLink}" style="background-color: #0070f2; color: white; padding: 10px 15px; text-decoration: none; border-radius: 4px;">
                                    Manage Vendors & Resend Invites
                                </a>
                            </p>
                        </div>
                    `
                };

				//TODO: investigate what sendMail is
                await transporter.sendMail(mailOptionsNotify);

                const idsToObject = staleInvites.map(v => v.ID);
                await UPDATE(DbAccessCodes).set({ adminNotified: true }).where({ ID: { in: idsToObject } });
                
                console.log(`[Monitor] Notification sent for ${idsToObject.length} vendors.`);
            } else {
                console.log("[Monitor] No stale invites found.");
            }

        } catch (error) {
            console.error("[Monitor] Error checking stale invites:", error);
        }

    }, 20 * 1000); // Run every hour
});