require('dotenv').config();
const cds = require('@sap/cds');
const express = require('express');

// Import modular routes
const importSuppliers = require('./routes/import-suppliers');
const exportSuppliers = require('./routes/export-suppliers');
const publicVisit = require('./routes/public-visit');

cds.on('bootstrap', (app) => {

    app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-supplier-email, x-access-code');

        if (req.method === 'OPTIONS') {
            return res.sendStatus(204);
        }

        next();
    });

    app.get('/', (req, res) => {
        res.status(200).send('SRV Service is running. Use /adminportal or /supplierportal via Router.');
    });

    app.use(express.json({ limit: '10mb' }));
    app.use(express.text({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Mount Routers
    // Syntax: app.use('/path', router);
    // Note: The routers are properly defined with express.Router() now.
    
    app.use('/import-suppliers', importSuppliers);
    app.use('/export-suppliers', exportSuppliers);
    app.use('/public', publicVisit);
});

module.exports = cds.server;
