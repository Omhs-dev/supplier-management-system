require('dotenv').config();
const cds = require('@sap/cds');
const nodemailer = require('nodemailer');
const { Readable } = require('stream');

module.exports = cds.service.impl(async function() {
    const { Submissions, AccessCodes } = this.entities;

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
        let { vendorEmail, vendorName, accessCode } = req.data;
        const appUrl = "https://port5174-workspaces-ws-8ytoc.eu30.applicationstudio.cloud.sap/"; 

        vendorEmail = vendorEmail ? vendorEmail.trim() : '';

        console.log(`[Security] 1. Processing invite for: '${vendorEmail}'`);

        try {
            await DELETE.from(AccessCodes).where({ email: vendorEmail });
            
            await INSERT.into(AccessCodes).entries({
                ID: cds.utils.uuid(), 
                email: vendorEmail,
                code: accessCode,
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
                        <p>Dear ${vendorName},</p>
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
                        <p>Dear ${vendorName},</p>
                        <p>Please use the following code to access the GR Upload Portal (link sent in previous email):</p>
                        <div style="background: #f4f4f4; padding: 15px; border-radius: 5px; margin: 20px 0; text-align: center; border-left: 5px solid #52c41a;">
                            <p style="margin: 0; color: #666; font-size: 12px; text-transform: uppercase;">Access Code</p>
                            <h1 style="margin: 5px 0; letter-spacing: 8px; color: #333; font-family: 'Courier New', monospace;">${accessCode}</h1>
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
        let { email, code } = req.data;
        email = email ? email.trim() : '';
        code = code ? code.trim() : '';

        const record = await SELECT.one.from(AccessCodes).where({ email: email, code: code });

        if (record) {
            return JSON.stringify({ 
                valid: true, 
                vendorName: record.vendorName 
            });
        } else {
            return JSON.stringify({ valid: false });
        }
    });
    this.on('CREATE', 'Submissions', async (req) => {
        const content = req.data.content;
        if (content) {
            if (content instanceof Readable) {
                const chunks = [];
                for await (const chunk of content) { chunks.push(chunk); }
                req.data.content = Buffer.concat(chunks);
            } 
            else if (typeof content === 'string') {
                req.data.content = Buffer.from(content, 'base64');
            }
        }
        await INSERT.into(Submissions).entries(req.data);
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