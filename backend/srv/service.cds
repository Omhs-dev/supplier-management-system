using my.grconfirmation as my from '../db/schema';

service VendorService {
    // Only allow CREATE (Insert) for anonymous vendors (who authenticate via headers)
    // No READ, UPDATE, DELETE allowed via OData URL
    @readonly: false
    @insertonly
    entity Submissions as projection on my.Submissions;
    
    // AccessCodes should NOT be exposed as an entity set at all to vendors
    // Logic is handled via actions only
    // entity AccessCodes as projection on my.AccessCodes;

    action sendInvite(vendorEmail: String, vendorName: String, accessCode: String) returns String;
    action verifyAccessCode(email: String, code: String) returns String;
}

/* Admin Service (For Internal Use Only) 
	Admin can see everything
*/
service AdminService {
    entity Submissions as projection on my.Submissions;
    entity Vendors as projection on my.Vendors;
    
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
        { Label: 'Vendor', Value: vendorName },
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
            { Value: vendorName },
            { Value: submissionDate },
            { Value: status }
        ]
    }
);
