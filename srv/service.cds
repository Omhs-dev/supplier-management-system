using my.sms as my from '../db/schema';

service SupplierService {
    // Only allow CREATE (Insert) for anonymous suppliers (who authenticate via headers)
    // No READ, UPDATE, DELETE allowed via OData URL
    @readonly: false
    @insertonly
    entity Submissions as projection on my.Submissions;
    
    // AccessCodes should NOT be exposed as an entity set at all to suppliers
    // Logic is handled via actions only
    // entity AccessCodes as projection on my.AccessCodes;

    action sendInvite(supplierEmail: String, supplierName: String, accessCode: String) returns String;
    action verifyAccessCode(email: String, code: String, token: String) returns String;
    action validateToken(token: String) returns Boolean;
}

/* Admin Service (For Internal Use Only) 
	Admin can see everything
*/
service AdminService {
    entity Submissions as select from my.Submissions {
        key ID,
        supplierName,
        submissionDate,
        status,
        userTimeZone,
        fileName,
        mediaType,
        items
    };
    entity Suppliers as projection on my.Suppliers;
    
    entity AccessCodes as projection on my.AccessCodes;
}

annotate AdminService.SubmissionItems with @(
    UI.LineItem: [
        { Label: 'Goods Name', Value: goodsName },
        { Label: 'Quantity', Value: quantity },
        { Label: 'Unit', Value: unit }
    ]
);

annotate AdminService.Submissions with @(
    UI.LineItem: [
        { Label: 'Supplier', Value: supplierName },
        { Label: 'Submission Date', Value: submissionDate },
        { Label: 'Status', Value: status }
    ],
    UI.Facets: [
        {
            $Type : 'UI.ReferenceFacet',
            ID : 'MainInfoFacet',
            Label : 'Main Info',
            Target : '@UI.FieldGroup#MainInfo',
        },
        {
            $Type : 'UI.ReferenceFacet',
            ID : 'ItemsFacet',
            Label : 'Items Info',
            Target : 'items/@UI.LineItem',
        }
    ],
    UI.FieldGroup #MainInfo: {
        Data : [
            { Value: supplierName },
            { Value: submissionDate },
            { Value: status }
        ]
    }
);
