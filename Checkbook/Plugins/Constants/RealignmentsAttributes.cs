namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_realignments entity.
    /// </summary>
    public static class RealignmentsAttributes
    {
        public const string Id = "book_realignmentsid";
        public const string Name = "book_name";
        public const string Amount = "book_newamount";
        public const string FiscalYear = "book_fiscalyear";            // formula column — read-only
        public const string NewFiscalYear = "book_newfiscalyear";      // editable goal_fiscalyear picklist
        public const string RealignmentStatus = "book_realignmentstatus";
        public const string RealignmentType = "book_realignmenttype";
        public const string CreditedLOA = "book_newcreditedloa";
        public const string DebitedLOA = "book_newdebitedloa";
        public const string CreditedRequirement = "book_newcreditedrequirement";
        public const string DebitedRequirement = "book_newdebitedrequirement";
        public const string CreditedPrioritization = "book_creditedprioritization";
        public const string DebitedPrioritization = "book_debitedprioritization";
        public const string CreditedMDEP = "book_creditedmdep";
        public const string DebitedMDEP = "book_debitedmdep";
        public const string PayeeConcurrence = "book_payeeconcurrence";
        public const string PayerConcurrence = "book_payerconcurrence";
        public const string StateApproved = "book_newstateapproved";
        public const string BEDecision = "book_bedecision";

        // Approval audit stamps + denial reason (State-Swap-style control on the
        // approval process). Written by RealignmentValidator on the approval /
        // denial transition; surfaced read-only on the form and by the
        // RealignmentApprovalProcess PCF. New columns — create in the maker portal
        // (Lookup -> systemuser for the *By fields, DateTime for the *On fields,
        // multiline text for the reason).
        public const string StateApprovedBy = "book_newstateapprovedby";
        public const string StateApprovedOn = "book_newstateapprovedon";
        public const string BEDecisionBy = "book_bedecisionby";
        public const string BEDecisionOn = "book_bedecisionon";
        public const string DenialReason = "book_denialreason";

        // National (RF-level) approval chain: NPM initiates → RI → CSOR → (BE, only when
        // Fund/SAG differs). Choice columns use the global book_approval option set
        // (Approved=0 / Denied=1 — same values as book_bedecision, see
        // RealignmentBEDecisionValues). *By = Lookup → systemuser, *On = DateTime.
        public const string RIDecision = "book_ridecision";
        public const string RIDecisionBy = "book_ridecisionby";
        public const string RIDecisionOn = "book_ridecisionon";
        public const string CSORDecision = "book_csordecision";
        public const string CSORDecisionBy = "book_csordecisionby";
        public const string CSORDecisionOn = "book_csordecisionon";
        public const string ConfirmCreditedLOA = "book_confirmcreditedloa";
        public const string ConfirmDebitedAccount = "book_confirmdebitedaccount";
        public const string SameFundandSAG = "book_samefundandsag";
        public const string Remarks = "book_remarks";
        public const string Fund = "book_fund";
        public const string StateCode = "statecode";

        // FY27 multi-line redesign (see docs/Realignment-FY27-Redesign.md).
        // EntryMode drives which debit unit the child items carry; the three
        // rollup fields are maintained by RealignmentRollup from active items.
        public const string EntryMode = "book_realignmententrymode";
        public const string TotalAmount = "book_totalamount";
        public const string AllSameFundSAG = "book_allsamefundsag";
        public const string ItemCount = "book_itemcount";
    }
}
