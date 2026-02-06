require('dotenv').config();
const cds = require('@sap/cds');
const nodemailer = require('nodemailer');
const { Readable } = require('stream');

module.exports = cds.service.impl(async function() {
    const { Submissions } = this.entities;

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
        const {vendorEmail, vendorName } = req.data;

        // change it after using BTP link
        const appUrl = "http://localhost:4004/vendor-portal/index.html";
        const mailOptions = {
            from: `"SAP CAP System" <${gmailUser}>`,
            to: vendorEmail,
            subject: `[Link] Please upload your GR Confirmation`,
            html: `
                <p>Dear ${vendorName}:</p>
                <p>Please click this link to upload your GR Confirmation: </p>
                <p><a href="${appUrl}">👉 Click here to the upload system</a></p>
                <p>Thank you for your cooperation!</p>
            `
        };

        try {
            await transporter.sendMail(mailOptions);
            return "E-maill send successfully!";
        } catch (error) {
            req.error(500, "Failed to send E-Mail: " + error.message);
        }
    });

this.on('CREATE', 'Submissions', async (req) => {
        const content = req.data.content;
        if (content) {
            if (content instanceof Readable) {
                const chunks = [];
                for await (const chunk of content) { chunks.push(chunk); }
                req.data.content = Buffer.concat(chunks);
                console.log("✅ Stream consumed & converted to Buffer. Size:", req.data.content.length);
            } 
            else if (typeof content === 'string') {
                req.data.content = Buffer.from(content, 'base64');
                console.log("✅ Base64 String converted to Buffer. Size:", req.data.content.length);
            }
        }
        
        console.log("📝 Executing manual INSERT to DB...");

        await INSERT.into(Submissions).entries(req.data);

        const newID = req.data.ID;
        console.log("🎉 INSERT successful. ID:", newID);
        console.log("------------------------------------------------");
        return req.data; 
    });

    this.after('READ', 'Submissions', (results) => {
        const records = Array.isArray(results) ? results : [results];

        for (const each of records) {
            if (each.content && Buffer.isBuffer(each.content)) {
                each.content = each.content.toString('base64');
                console.log(`✅ [DOWNLOAD] Converted Buffer to Base64 for ID: ${each.ID ? each.ID.substring(0,8) : 'unknown'}...`);
            }
        }
    });

    this.after('CREATE', 'Submissions', async (results) => {
        const submission = Array.isArray(results) ? results[0] : results;
        const targetTimeZone = submission.userTimeZone || 'UTC';
        const formattedDate = new Date(submission.submissionDate).toLocaleString('en-GB', {
            timeZone: targetTimeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });

        console.log("------------------------------------------------");
        console.log(`Received a new submission! ID: ${submission.ID}`);
        console.log(`Preparing to send email back...`);
        console.log("------------------------------------------------");
        console.log(`[E-Mail Server] Ready to send confirmation email to vendor  ${submission.vendorName} ...`);

        const mailOptions = {
            from: `"SAP Admin System" <${gmailUser}>`,
            to: testEMAIL,
            subject: `[Submission confirmation] We just received your submission (ID: ${submission.ID.substring(0, 8)})`,
            text: `Dear ${submission.vendorName},\n\nThank you for your submission.\n\nWe appreciate your effort and will review your submission shortly.\n\nSubmission Time: ${formattedDate} (${targetTimeZone})\n\nThank you!`,
        };

        try {
            const info = await transporter.sendMail(mailOptions);
            console.log('[E-Mail Server] E-maill sent successfully! Message ID: %s', info.messageId);
        } catch (error) {
            console.error('[E-Mail Server] Failed to send E-Mail:', error);
        }
    });
});