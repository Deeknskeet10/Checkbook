namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_requirementdetails entity.
    /// Items an NPM adds to a Requirement; the source for Itemized Details.
    /// </summary>
    public static class RequirementDetailsAttributes
    {
        public const string Id = "book_requirementdetailsid";
        public const string Name = "book_name";
        public const string Requirement = "book_requirement";
        public const string Item = "book_item";
        public const string Category = "book_category";
        public const string QuantityType = "book_quantitytype";
        public const string TDC = "book_tdc";
        /// <summary>
        /// Datetime "touch" column — stamped by RequirementUpdatedOnCascade when an
        /// upstream name (Requirement / RF / Prioritization / Requirement Detail)
        /// changes. Its only job is to be a filter attribute that re-fires this
        /// row's name builder; never read it for business logic.
        /// </summary>
        public const string RequirementUpdatedOn = "book_requirementupdatedon";

        public const string StateCode = "statecode";

        // Direct funding fields — populated only when the parent Requirement
        // has NO Prioritization (the no-Prio path). These are sum-of-junction
        // roll-ups maintained by RequirementDetailFundingRollup.
        public const string ValidatedAmount = "book_validatedamount"; // decimal
        public const string FundedAmount = "book_fundedamount";       // decimal
    }
}