const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../env.runtime') });
const nodemailer = require('nodemailer');
const { escapeHtml } = require('../security/validate');

const gmailUser = process.env.GMAIL_USER;
const gmailPass = process.env.GMAIL_PASS;
const testEMAIL = process.env.TEST_EMAIL;

function ensureMailConfig() {
    if (!gmailUser || !gmailPass) {
        const err = new Error('GMAIL_USER or GMAIL_PASS is missing');
        err.code = 'EMAIL_CONFIG_MISSING';
        throw err;
    }
}

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: gmailUser,
        pass: gmailPass
    }
});

function getBackendPublicBaseUrl() {
    if (process.env.BACKEND_PUBLIC_URL) {
        return process.env.BACKEND_PUBLIC_URL.replace(/\/$/, '');
    }

    if (process.env.VCAP_APPLICATION) {
        try {
            const vcap = JSON.parse(process.env.VCAP_APPLICATION);
            const appUri = Array.isArray(vcap.application_uris) ? vcap.application_uris[0] : null;
            if (appUri) return `https://${appUri}`;
        } catch (e) {
            console.error('[E-Mail Server] Failed to parse VCAP_APPLICATION:', e.message);
        }
    }

    return 'http://localhost:4004';
}

const backendPublicBaseUrl = getBackendPublicBaseUrl();
const emailLogoUrl = `${backendPublicBaseUrl}/schwarz-logo/SchwarzDigits_Logo_primary_horizontal_pos_RGB.png`;

function buildEmailLayout({ title, contentHtml }) {
    return `
        <div style="font-family: Arial, sans-serif; background: #f5f7fa; padding: 24px; color: #1f2937;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
                <tr>
                    <td style="padding: 24px 24px 12px 24px; border-bottom: 1px solid #eef2f7;">
                        <img src="${emailLogoUrl}" alt="Schwarz IT" style="height: 32px; width: auto;" />
                    </td>
                </tr>
                <tr>
                    <td style="padding: 20px 24px 6px 24px;">
                        <h2 style="margin: 0; color: #0070f2; font-size: 22px;">${title}</h2>
                    </td>
                </tr>
                <tr>
                    <td style="padding: 8px 24px 24px 24px;">
                        ${contentHtml}
                    </td>
                </tr>
                <tr>
                    <td style="padding: 16px 24px; border-top: 1px solid #eef2f7; font-size: 12px; color: #6b7280; line-height: 1.6;">
                        <strong style="color: #374151;">Schwarz IT</strong><br/>
                        Schwarz Supplier Management System<br/>
                        This is an automatically generated message. Please do not reply directly to this email.
                    </td>
                </tr>
            </table>
        </div>
    `;
}

async function sendMail(options) {
    try {
        ensureMailConfig();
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
        from: `"Schwarz IT" <${gmailUser}>`,
        to: supplierEmail,
        subject: `[Step 1/2] Your Access Link: Upload The Supply Information`,
        html: buildEmailLayout({
            title: 'Supplier Upload Request',
            contentHtml: `
                <p>Dear ${safeName},</p>
                <p>Please use the secure link below to access the Supplier Upload Portal and submit your requested information.</p>
                <p style="text-align: center; margin: 28px 0;">
                    <a href="${trackingUrl}" style="display:inline-block; background-color: #0070f2; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 15px;">
                        Open Upload Portal
                    </a>
                </p>
                <p style="text-align: center; color: #c2410c; margin-bottom: 20px; font-size: 14px;"><strong>Please note:</strong> Both the link and access code will expire in 72 hours.</p>
                <div style="background: #fffbe6; border: 1px solid #ffe58f; padding: 12px; border-radius: 6px; color: #b45309;">
                    <strong>Security Notice:</strong><br/>
                    Your access code will be sent in a separate email for security reasons.
                </div>
            `
        })
    };

    const mailOptionsCode = {
        from: `"Schwarz IT" <${gmailUser}>`,
        to: supplierEmail,
        subject: `[Step 2/2] Your Security Access Code`,
        html: buildEmailLayout({
            title: 'Security Access Code',
            contentHtml: `
                <p>Dear ${safeName},</p>
                <p>Please use the following access code together with the secure link sent previously.</p>
                <div style="background: #f9fafb; padding: 16px; border-radius: 6px; margin: 20px 0; text-align: center; border-left: 4px solid #16a34a;">
                    <p style="margin: 0; color: #6b7280; font-size: 12px; text-transform: uppercase;">Access Code</p>
                    <h1 style="margin: 6px 0; letter-spacing: 8px; color: #111827; font-family: 'Courier New', monospace;">${safeCode}</h1>
                </div>
                <p style="text-align: center; color: #c2410c; margin-bottom: 20px; font-size: 14px;"><strong>Please note:</strong> Both the link and access code will expire in 72 hours.</p>
                <p style="font-size: 12px; color: #6b7280;">Please keep this code confidential and do not share it with unauthorized persons.</p>
            `
        })
    };

    await sendMail(mailOptionsLink);
    await sendMail(mailOptionsCode);
}

async function sendSupplierConfirmation(supplierEmail, supplierName, fileName, itemsCount) {
    const safeSupplierName = escapeHtml(supplierName || 'Supplier');
    const safeFileName = escapeHtml(fileName || 'No attachment');
    const confirmationMail = {
        from: `"Schwarz IT" <${gmailUser}>`,
        to: supplierEmail,
        subject: `[Confirmation] Submission Received`,
        html: buildEmailLayout({
            title: 'Submission Received',
            contentHtml: `
                <p>Dear ${safeSupplierName},</p>
                <p>This is to confirm that Schwarz IT has received your submission successfully.</p>
                <ul style="padding-left: 18px;">
                    <li><strong>File:</strong> ${safeFileName}</li>
                    <li><strong>Items Count:</strong> ${itemsCount}</li>
                    <li><strong>Received At:</strong> ${new Date().toLocaleString()}</li>
                </ul>
                <p>Thank you for your cooperation.</p>
            `
        })
    };
    await sendMail(confirmationMail);
}

async function sendAdminNotification(submission) {
    const mailOptions = {
        from: `"Schwarz IT" <${gmailUser}>`,
        to: testEMAIL,
        subject: `[Submission Received] ID: ${submission.ID.substring(0, 8)}`,
        html: buildEmailLayout({
            title: 'Submission Notification',
            contentHtml: `
                <p>A new supplier submission has been received.</p>
                <ul style="padding-left: 18px;">
                    <li><strong>Submission ID:</strong> ${escapeHtml(submission.ID)}</li>
                    <li><strong>Supplier:</strong> ${escapeHtml(submission.supplierName || '')}</li>
                    <li><strong>File:</strong> ${escapeHtml(submission.fileName || 'No attachment')}</li>
                </ul>
            `
        })
    };
    await sendMail(mailOptions);
}

async function sendStaleInviteAlert(staleInvitesCount, supplierListHtml, adminLink) {
    const mailOptionsNotify = {
        from: `"Schwarz IT" <${gmailUser}>`,
        to: testEMAIL, // Notify Admin
        subject: `[Alert] ${staleInvitesCount} Supplier(s) Pending > 24 Hours`,
        html: buildEmailLayout({
            title: 'Stale Invite Alert',
            contentHtml: `
                <p>The following suppliers have not submitted data within 24 hours:</p>
                <ul>${supplierListHtml}</ul>
                <p style="margin-top: 20px;">
                    <a href="${adminLink}" style="display:inline-block; background-color: #0070f2; color: #ffffff; padding: 10px 16px; text-decoration: none; border-radius: 6px;">
                        Manage Suppliers & Resend Invites
                    </a>
                </p>
            `
        })
    };
    await sendMail(mailOptionsNotify);
}

module.exports = {
    sendInviteEmails,
    sendSupplierConfirmation,
    sendAdminNotification,
    sendStaleInviteAlert
};