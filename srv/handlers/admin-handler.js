const fs = require('fs');
const path = require('path');
const { Parser } = require('json2csv');

const CSV_PATH = path.join(__dirname, '../../db/data/my.sms-Suppliers.csv');

async function syncSuppliersToCsv(srv) {
    try {
        const { Suppliers } = srv.entities;
        // Fetch ALL suppliers for full sync
        const suppliers = await srv.run(SELECT.from(Suppliers));

        if (!suppliers || suppliers.length === 0) {
            // Keep header if empty?
            fs.writeFileSync(CSV_PATH, 'ID,name,email\n');
            return;
        }

        const fields = ['ID', 'name', 'email'];
        const json2csvParser = new Parser({ fields });
        const csv = json2csvParser.parse(suppliers);
        
        fs.writeFileSync(CSV_PATH, csv);
        console.log(`[Admin] Synced ${suppliers.length} suppliers to CSV at ${CSV_PATH}`);
    } catch (error) {
        console.error("[Admin] Failed to sync CSV:", error);
    }
}

module.exports = {
    syncSuppliersToCsv
};
