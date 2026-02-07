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
	const r = req._?.req; // express req in CAP
	return r?.ip || r?.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || r?.socket?.remoteAddress || "unknown";
}

function reject(req, status, message) {
	return req.reject(status, message);
}

function sha256(str) { 
	return crypto.createHash('sha256').update(str).digest('hex'); 
}

module.exports = cds.service.impl(async function () {
	// Access the Entities from the Service Definition
	const { Submissions, AccessCodes } = this.entities;
    // NOTE: If we split services, we might need to access entities via cds.entities('my.grconfirmation') 
    // to be safe, especially inside shared logic.
    const MyEntities = cds.entities('my.grconfirmation');
    const DbAccessCodes = MyEntities.AccessCodes; // Use the DB definition directly for internal checks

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
		// let { vendorEmail, vendorName, accessCode } = req.data;

		const ip = getIp(req);
		console.log("ip: ", ip)
		const blockedUntil = inviteFailures.isBlocked(`sendInvite:${ip}`);
		if (blockedUntil) return reject(req, 429, "Too many failed attempts. Try again later.");

		const lim = inviteLimiter.allow(`sendInvite:${ip}`, 10, 60_000); // 10/min per IP
		if (!lim.ok) return reject(req, 429, "Too many requests. Slow down.");

		let vendorEmail, vendorName, accessCode;
		const appUrl = "http://localhost:5174/vendor-portal/index.html";

		// vendorEmail = vendorEmail ? vendorEmail.trim() : '';

		console.log(`[Security] 1. Processing invite for: '${vendorEmail}'`);

		try {
			vendorEmail = assertEmail(req.data.vendorEmail);
			vendorName = assertPlainText(req.data.vendorName, 100, "vendorName");
			accessCode = assertAccessCode(req.data.accessCode);
		} catch (e) {
			inviteFailures.noteFailure(`sendInvite:${ip}`, 5, 60_000, 15 * 60_000); // 5 bad/min => 15m block
			return reject(req, e.statusCode || 400, e.message);
		}

		// IMPORTANT: escape user-controlled text before placing into HTML
		const safeName = escapeHtml(vendorName);

		// If you include accessCode in email:
		const safeCode = escapeHtml(accessCode);

		try {
			await DELETE.from(DbAccessCodes).where({ email: vendorEmail });

			await INSERT.into(DbAccessCodes).entries({
				ID: cds.utils.uuid(),
				email: vendorEmail,
				code: sha256(accessCode),
				// in case we want the unhashed code
				// code: accessCode,
				vendorName: vendorName,
				createdAt: new Date().toISOString()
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
                            <a href="${appUrl}" style="background-color: #0070f2; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; font-size: 16px;">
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
		console.log("acces part IP:", ip)

        // 1. Rate Limiting (5 tries per minute)
        const lim = inviteLimiter.allow(`verify:${ip}`, 5, 60_000); 
        if (!lim.ok) return reject(req, 429, "Too many attempts. Please wait.");
		
		let { email, code } = req.data;
		email = email ? email.trim() : '';
		code = code ? code.trim() : '';

		const hashedCode = sha256(code);
    	const record = await SELECT.one.from(DbAccessCodes).where({ email: email, code: hashedCode }); // Match hash

        if (record) {
            // Check Expiry (24 hours = 86400000 ms)
            const now = new Date();
            const created = new Date(record.createdAt);
            // const isExpired = (now - created) > 24 * 60 * 60 * 1000;
            const isExpired = (now - created) > 1000 * 60;

            if (isExpired) {
                // Return false (silent failure) or specific error
                return JSON.stringify({ valid: false, error: "Code expired" });
            }

			// // Update verifiedAt timestamp to start the 15-minute session timer
			await UPDATE(DbAccessCodes).set({ verifiedAt: new Date().toISOString() }).where({ ID: record.ID });

            // OPTIONAL: One-time use enforcement
            // If you want strict one-time use, delete it now or mark it 'used'
            // await DELETE.from(AccessCodes).where({ ID: record.ID });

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
			// 1. AUTHENTICATION CHECK
			// We require the frontend to send x-vendor-email and x-access-code headers
			const authEmail = req.headers['x-vendor-email'];
			const authCode = req.headers['x-access-code'];

			if (!authEmail || !authCode) {
				return req.reject(401, "Missing authentication headers");
			}

			const hashedCode = sha256(authCode);
			const authRecord = await SELECT.one.from(DbAccessCodes).where({ email: authEmail, code: hashedCode });

			if (!authRecord) return req.reject(403, "Invalid credentials or code");

			// Check Expiry (Total code lifespan 24h)
			const now = new Date();
			const created = new Date(authRecord.createdAt);
			if ((now - created) > 1000 * 60) return req.reject(403, "Access code expired");

			// Check Session Timeout (15 minutes from verification)
			if (!authRecord.verifiedAt) {
				return req.reject(403, "Session invalid. Please verify code again.");
			}

			const verifiedTime = new Date(authRecord.verifiedAt);
			if ((now - verifiedTime) > 60 * 1000) {
				return req.reject(403, "Session timed out (15 min limit). Please verify again.");
			}

			// 2. DATA VALIDATION
			// Use the validated vendor name from DB (prevents spoofing)
			const vendorName = authRecord.vendorName; 

			const cleanedItems = validateItems(req.data.items);

			// file checks (server-side)
			const { fileName, mediaType, buffer } = assertPdfUpload({
				fileName: req.data.fileName,
				mediaType: req.data.mediaType,
				contentBase64: req.data.content
			});

			// overwrite normalized/validated fields
			req.data.vendorName = vendorName;
			req.data.items = cleanedItems;

			// Assign file data (automatically handles nulls if no file)
			req.data.fileName = fileName;
			req.data.mediaType = mediaType;
			req.data.content = buffer; // store as binary (or null)

			// optional: server time authoritative
			req.data.submissionDate = new Date().toISOString();
		} catch (e) {
			return req.reject(e.statusCode || 400, e.message);
		}

		// then do your insert (as you already do)
		await INSERT.into(Submissions).entries(req.data);

		// One-time use: Delete the access code strictly after successful use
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
});