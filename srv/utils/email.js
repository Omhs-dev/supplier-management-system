require('dotenv').config();
const nodemailer = require('nodemailer');
const { escapeHtml } = require('../security/validate');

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

async function sendMail(options) {
    try {
        await transporter.sendMail(options);
        return true;
    } catch (error) {
        console.error('[E-Mail Server] Failed:', error.message);
        // We don't throw here to avoid crasing the request if email fails, 
        // but maybe we should depending on the caller. 
        // in service.js sendInvite caught it and req.error(500...).
        throw error;
    }
}

async function sendInviteEmails(supplierEmail, safeName, safeCode, trackingUrl) {
    const mailOptionsLink = {
        from: `"SAP CAP System" <${gmailUser}>`,
        to: supplierEmail,
        subject: `[Step 1/2] Action Required: Upload SMS Data`,
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                <h2 style="color: #0070f2;">Supplier Upload Request</h2>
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
        to: supplierEmail,
        subject: `[Step 2/2] Your Security Access Code`,
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                <h3 style="color: #333;">Security Access Code</h3>
                <p>Dear ${safeName},</p>
                <p>Please use the following code to access the Supplier Upload Portal (link sent in previous email):</p>
                <div style="background: #f4f4f4; padding: 15px; border-radius: 5px; margin: 20px 0; text-align: center; border-left: 5px solid #52c41a;">
                    <p style="margin: 0; color: #666; font-size: 12px; text-transform: uppercase;">Access Code</p>
                    <h1 style="margin: 5px 0; letter-spacing: 8px; color: #333; font-family: 'Courier New', monospace;">${safeCode}</h1>
                </div>
                <p style="font-size: 12px; color: #999;">Do not share this code with anyone.</p>
            </div>
        `
    };

    await sendMail(mailOptionsLink);
    await sendMail(mailOptionsCode);
}

async function sendSupplierConfirmation(supplierEmail, supplierName, fileName, itemsCount) {
    const confirmationMail = {
        from: `"SAP CAP System" <${gmailUser}>`,
        to: supplierEmail,
        subject: `[Confirmation] Submission Received`,
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                <h2 style="color: #0070f2;">Request Received</h2>
                <p>Dear ${supplierName},</p>
                <p>This is a confirmation that we have received your submission successfully.</p>
                <ul>
                    <li><strong>File:</strong> ${fileName}</li>
                    <li><strong>Items Count:</strong> ${itemsCount}</li>
                    <li><strong>Date:</strong> ${new Date().toLocaleString()}</li>
                </ul>
                <p>Thank you!</p>
            </div>
        `
    };
    await sendMail(confirmationMail);
}

async function sendAdminNotification(submission) {
    const mailOptions = {
        from: `"SAP Admin System" <${gmailUser}>`,
        to: testEMAIL,
        subject: `[Submission Received] ID: ${submission.ID.substring(0, 8)}`,
        text: `Dear ${submission.supplierName},\n\nWe received your file: ${submission.fileName}.\n\nThank you!`
    };
    await sendMail(mailOptions);
}

async function sendStaleInviteAlert(staleInvitesCount, supplierListHtml, adminLink) {
    const mailOptionsNotify = {
        from: `"SAP Monitor" <${gmailUser}>`,
        to: testEMAIL, // Notify Admin
        subject: `[Alert] ${staleInvitesCount} Supplier(s) Pending > 24 Hours`,
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px;">
                <h2 style="color: #d46b08;">⚠️ Stale Invite Alert</h2>
                <p>The following suppliers have not submitted their data within 24 hours:</p>
                <ul>
                    ${supplierListHtml}
                </ul>
                <p>
                    <a href="${adminLink}" style="background-color: #0070f2; color: white; padding: 10px 15px; text-decoration: none; border-radius: 4px;">
                        Manage Suppliers & Resend Invites
                    </a>
                </p>
            </div>
        `
    };
    await sendMail(mailOptionsNotify);
}

module.exports = {
    sendInviteEmails,
    sendSupplierConfirmation,
    sendAdminNotification,
    sendStaleInviteAlert
};