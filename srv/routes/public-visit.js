const cds = require('@sap/cds');
const router = require('express').Router();

function getSupplierPortalBaseUrl(req) {
    if (process.env.SUPPLIER_PORTAL_URL) {
        return process.env.SUPPLIER_PORTAL_URL.replace(/\/$/, '');
    }

    const host = String(req.get('host') || '').trim();

    // 1. Local environment
    const isLocal = !process.env.VCAP_APPLICATION;
    if (isLocal) return 'http://localhost:5174/supplierportal'; // Local Supplier Portal

    // 2. Explicit Env Var check
    if (process.env.APP_ROUTER_URL) {
         return process.env.APP_ROUTER_URL.replace(/\/$/, '') + '/supplierportal';
    }

    // 3. Cloud Logic
    if (host) {
        let routerHost = host;
        
        // KNOWN DEPLOYMENT FIX:
        // SRV Host: ...-schwarz-supplier-management-system-srv...
        // Router Host: ...-schwarz-supplier-management-syst4776cf2b...
        
        // Check for the specific long SRV name and replace with the known truncated Router name
        if (routerHost.includes('schwarz-supplier-management-system-srv')) {
            routerHost = routerHost.replace('schwarz-supplier-management-system-srv', 'schwarz-supplier-management-syst4776cf2b');
        } 
        // Fallback: If it's a standard -srv suffix but not the long one above
        else if (routerHost.includes('-srv')) {
            routerHost = routerHost.replace('-srv', '-router');
        }

        return `https://${routerHost}/supplierportal`;
    }



    if (origin) {
        try {
            const url = new URL(origin);
            url.hostname = swapToSupplierHost(url.hostname);
            return `${url.protocol}//${url.host}`.replace(/\/$/, '');
        } catch (e) {
            // ignore malformed origin and fall through
        }
    }

    return 'https://localhost';
}

router.get('/visit/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { AccessCodes } = cds.entities('my.sms');

        const record = await cds.run(SELECT.one.from(AccessCodes).where({ ID: id }));
        
        const now = new Date();
        const created = record ? new Date(record.createdAt) : new Date();
        const isLinkExpired = record ? (now - created) > 1000 * 60: true; // 24 hours

        console.log("record found status: ", !!record)
        if (!record) {
            return res.status(404).send(`<!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Link Invalid</title>
                <style>
                    body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                    .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #ff4d4f; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                    h3 { margin: 0 0 0.5em; color: #ff4d4f; font-weight: 600; font-size: 24px; }
                    p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                </style>
            </head>
            <body>
                <div class="card">
                    <h3>Link Invalid</h3>
                    <p>This secure link is invalid or does not exist.</p>
                    <p>Please check your URL or contact support to request a new link.</p>
                </div>
            </body>
            </html>`);
        }

        if (isLinkExpired) {
            console.log("[warning] Link invalid (Expired) -----")
            return res.status(403).send(`<!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Link Expired</title>
                <style>
                    body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                    .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #ff4d4f; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                    h3 { margin: 0 0 0.5em; color: #ff4d4f; font-weight: 600; font-size: 24px; }
                    p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                </style>
            </head>
            <body>
                <div class="card">
                    <h3>Link Expired</h3>
                    <p>This secure link has expired (24h limit).</p>
                    <p>Please contact support to request a new link.</p>
                </div>
            </body>
            </html>`);
        }

        if (record.visitCount >= 3) {
            return res.status(403).send(`
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <title>Link Expired</title>
                    <style>
                        body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                        .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #0070f2; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                        .icon { margin-bottom: 20px; }
                        h3 { margin: 0 0 0.5em; color: #0070f2; font-weight: 600; font-size: 24px; }
                        p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="icon">
                            <svg viewBox="64 64 896 896" focusable="false" width="48" height="48" fill="#0070f2" aria-hidden="true"><path d="M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372zM464 336a48 48 0 1096 0 48 48 0 10-96 0zm72 112h-48c-4.4 0-8 3.6-8 8v272c0 4.4 3.6 8 8 8h48c4.4 0 8-3.6 8-8V456c0-4.4-3.6-8-8-8z"></path></svg>
                        </div>
                        <h3>Link Expired</h3>
                        <p>This link has exceeded the maximum number of clicks.<br>Please contact support@exemple.com to request a new Link.</p>
                    </div>
                </body>
                </html>
            `);
        }

        if (record.failedAttempts >= 3) {
            return res.status(403).send(`
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <title>Access Locked</title>
                    <style>
                        body { margin: 0; padding: 0; background-color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; height: 100vh; display: flex; justify-content: center; align-items: center; }
                        .card { background: white; width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid #ff4d4f; box-shadow: 0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09); }
                        .icon { margin-bottom: 20px; }
                        h3 { margin: 0 0 0.5em; color: #ff4d4f; font-weight: 600; font-size: 24px; }
                        p { margin: 0 0 1em; color: rgba(0, 0, 0, 0.45); font-size: 14px; line-height: 1.5; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="icon">
                            <svg viewBox="64 64 896 896" focusable="false" width="48" height="48" fill="#ff4d4f" aria-hidden="true"><path d="M512 304c-79.5 0-144 64.5-144 144v48h-16c-17.7 0-32 14.3-32 32v320c0 17.7 14.3 32 32 32h320c17.7 0 32-14.3 32-32V528c0-17.7-14.3-32-32-32h-16v-48c0-79.5-64.5-144-144-144zm96 192h-192v-48c0-53 43-96 96-96s96 43 96 96v48z"></path></svg>
                        </div>
                        <h3>Access Locked</h3>
                        <p>Maximum password attempts exceeded.<br>Please contact support to request a new link.</p>
                    </div>
                </body>
                </html>
            `);
        }

        await cds.run(UPDATE(AccessCodes).set({ visitCount: (record.visitCount || 0) + 1 }).where({ ID: id }));

        if ((record.visitCount || 0) + 1 >= 3 && record.submissionID) {
            const { Submissions } = cds.entities('my.sms');
            await cds.run(UPDATE(Submissions).set({ status: 'Expired_Limit' }).where({ ID: record.submissionID, status: 'Sent' }));
        }

        const supplierPortalBaseUrl = getSupplierPortalBaseUrl(req);
        const redirectUrl = `${supplierPortalBaseUrl}/?id=${encodeURIComponent(id)}`;

        res.redirect(redirectUrl);
    } catch (err) {
        console.error("Visit tracking error:", err);
        res.status(500).send("System Error");
    }
});

module.exports = router;
