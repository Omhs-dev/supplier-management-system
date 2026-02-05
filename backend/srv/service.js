require("dotenv").config();
const cds = require('@sap/cds');
const nodemailer = require('nodemailer');

// console.log("USER:", process.env.GMAIL_USER);
// console.log("PASS:", process.env.GMAIL_PASS ? "LOADED" : "MISSING");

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
        // const appUrl = "http://localhost:4004/app/vendor_portal/src/App.jsx";
        const appUrl = "https://port5174-workspaces-ws-dk1l2.eu30.applicationstudio.cloud.sap/";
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