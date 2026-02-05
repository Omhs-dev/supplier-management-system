const cds = require('@sap/cds');
const nodemailer = require('nodemailer');

module.exports = cds.service.impl(async function() {

    const { Submissions } = this.entities;

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: 'mengxibitan.yu@gmail.com', 
            pass: 'oiff gosd nsye bhap'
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
            from: '"SAP CAP System" <mengxibitan.yu@gmail.com>',
            to: 'callmexin.yu@gmail.com',
            subject: `[Submission confirmation] We just received your submission (ID: ${submission.ID.substring(0, 8)})`,
            text: `Dear ${submission.vendorName},\n\nThank you for your submission.\n\nWe appreciate your effort and will review your submission shortly.\n\nSubmission Time: ${formattedDate} (${targetTimeZone})\n\nThank you!`,
        };

        try {
            const info = await transporter.sendMail(mailOptions);
            console.log('[E-Mail Server] E-maill send successfully! Message ID: %s', info.messageId);
        } catch (error) {
            console.error('[E-Mail Server] Failed to send E-Mail:', error);
        }
    });
});