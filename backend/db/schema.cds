namespace my.grconfirmation;

entity Submissions {
    key ID : UUID;
    vendorName : String(100);
    submissionDate : DateTime;
    status : String(20) default 'Pending';
    userTimeZone : String(50);
    fileName : String(200);
    mediaType : String(100);
    content : LargeBinary;
    items : Composition of many SubmissionItems on items.parent = $self;
}

entity SubmissionItems {
    key ID : UUID;
    parent : Association to Submissions;
    goodsName : String(100);
    quantity : Integer;
    unit : String(20);
}

entity AccessCodes {
    key ID: UUID;
    email : String(100);
    code : String(10);
    vendorName : String(100);
    createdAt : DateTime;
    verifiedAt : DateTime;
    visitCount : Integer default 0;
    failedAttempts : Integer default 0;
    adminNotified : Boolean default false;
    submissionID : UUID;
}

entity Vendors {
    key ID : UUID;
    name : String(100);
    email : String(100);
}
