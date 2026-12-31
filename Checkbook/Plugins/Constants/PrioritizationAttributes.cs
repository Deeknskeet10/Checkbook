namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_prioritization entity.
    /// </summary>
    public static class PrioritizationAttributes
    {
        public const string Id = "book_prioritizationid";
        public const string Name = "book_name";
        public const string StatePriority = "book_statepriority";
        public const string ApprovalStatus = "book_approvalstatus";
        public const string FundedAmountTDP = "book_newfundedamounttdp";
        public const string RequestedAmount = "book_newrequestedamount";
        public const string UnfundedAmount = "book_unfundedamount";
        public const string ValidatedAmount = "book_validatedamount";
        /// <summary>Decimal, written only by SpendPlanActualRollup. Blank = no Actual entered.</summary>
        public const string SpendPlanActual = "book_spendplanactual";
        public const string FundingMode = "book_fundingmode";
        public const string RequirementFunding = "book_requirementfunding";
        public const string Requirement = "book_requirement";
        public const string State = "book_state";
        public const string FundCenter = "book_fundcenter";
        public const string FiscalYear = "book_newfiscalyear";
        public const string LineOfAccounting = "book_lineofaccounting";
        public const string MDEP = "book_mdep";
        public const string LIN = "book_lin";
        public const string RequirementType = "book_requirementtype";
        public const string SpendPlanGenerated = "book_spendplangenerated";
        public const string UFRGenerated = "book_ufrgenerated";
        public const string PriorityAutoNumber = "book_priorityautonumber";
        public const string Quantities = "book_quantities";
        public const string ReferenceNumber = "book_referencenumber";
        public const string StatutoryJustification = "book_statutoryjustification";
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
