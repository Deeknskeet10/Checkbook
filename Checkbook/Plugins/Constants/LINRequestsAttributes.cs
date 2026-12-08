namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_linrequests. book_name is built by the
    /// "LIN Request - Create Name" classic workflow from the LIN and
    /// Prioritization names.
    /// </summary>
    public static class LINRequestsAttributes
    {
        public const string Id = "book_linrequestsid";
        public const string Name = "book_name";
        public const string Prioritization = "book_prioritization";
        public const string LIN = "book_lin";

        /// <summary>
        /// Datetime "touch" column — stamped by RequirementUpdatedOnCascade when the
        /// parent Prioritization is renamed; a trigger attribute on the name workflow.
        /// </summary>
        public const string RequirementUpdatedOn = "book_requirementupdatedon";

        public const string StateCode = "statecode";
    }
}
