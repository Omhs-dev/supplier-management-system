namespace my.grconfirmation;

entity Submissions {
    key ID : UUID;
    vendorName : String(100);
    submissionDate : DateTime;
    status : String(20) default 'Pending';
    userTimeZone : String(50);
    fileName : String(200);
    mediaType : String(100);
    @Core.MediaType: mediaType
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
