const fs = require('fs');
const path = require('path');
const cds = require('@sap/cds');

const CSV_PATH = path.join(__dirname, '../../db/data/my.sms-Suppliers.csv');

function toCsvCell(value) {
    return String(value ?? '')
        .replaceAll('"', '')
        .replace(/[\r\n]+/g, ' ')
        .replaceAll(',', ' ')
        .trim();
}

function buildSuppliersCsvRows(suppliers) {
    const header = 'ID,name,email';
    if (!suppliers || suppliers.length === 0) return `${header}\n`;

    const rows = suppliers.map((supplier) => {
        const id = toCsvCell(supplier.ID);
        const name = toCsvCell(supplier.name);
        const email = toCsvCell(supplier.email);
        return `${id},${name},${email}`;
    });

    return `${header}\n${rows.join('\n')}\n`;
}

async function syncSuppliersToCsv(srv) {
    // Only run in local environment
    if (process.env.VCAP_APPLICATION) return;

    try {
        const DbSuppliers = cds.entities('my.sms').Suppliers;
        const suppliers = await cds.run(SELECT.from(DbSuppliers));

        const csv = buildSuppliersCsvRows(suppliers);
        console.log(`[Admin] Writing CSV content preview: ${csv.substring(0, 100)}...`);
        fs.writeFileSync(CSV_PATH, csv, 'utf8');
        console.log(`[Admin] Synced ${suppliers.length} suppliers to CSV at ${CSV_PATH}`);
    } catch (error) {
        console.error("[Admin] Failed to sync CSV:", error);
    }
}

module.exports = {
    syncSuppliersToCsv
};
