namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_requirementfunding entity.
    /// </summary>
    public static class RequirementFundingAttributes
    {
        public const string Id = "book_requirementfundingid";
        public const string Name = "book_name";
        public const string TDP = "book_newtdp";
        public const string FundedAmount = "book_newfundedamount";
        public const string ValidatedAmount = "book_newvalidatedamount";
        public const string LineOfAccounting = "book_lineofaccounting";
        public const string Requirement = "book_requirement";
        public const string FundCenter = "book_fundcenter";
        public const string FiscalYear = "book_newfiscalyear";
        public const string FundingValidated = "book_newfundingvalidated";
        public const string Withholding = "book_newwithholding";
        /// <summary>
        /// Datetime "touch" column — stamped by RequirementUpdatedOnCascade when an
        /// upstream name (Requirement / RF / Prioritization / Requirement Detail)
        /// changes. Its only job is to be a filter attribute that re-fires this
        /// row's name builder; never read it for business logic.
        /// </summary>
        public const string RequirementUpdatedOn = "book_requirementupdatedon";

        public const string StateCode = "statecode";
    }
}
