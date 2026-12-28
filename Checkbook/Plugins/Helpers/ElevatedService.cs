using System;
using Microsoft.Xrm.Sdk;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// SYSTEM-context organization service: cross-state reads, authorized financial postings,
    /// and derived-field touch stamps (<see cref="ForDerivedFieldSync"/>).
    ///
    /// Steps are registered as "Calling User", so a Virginia user saving a swap cannot read
    /// Maryland's Prioritization Funding (owned by Maryland's business unit) and a plain
    /// RetrieveMultiple returns nothing. <c>CreateOrganizationService(null)</c> runs as SYSTEM
    /// with no per-environment registration, so the behavior ships inside the DLL.
    ///
    /// <see cref="OrElse"/> is for reads whose results are then validated (e.g. "both lines belong to State A /
    /// State B on the swap"). Writes use <see cref="ForAuthorizedPosting"/>, and only after the plugin
    /// has authorized the acting user itself — except name-touch stamps, which use
    /// <see cref="ForDerivedFieldSync"/>.
    ///
    /// <see cref="Base.PluginBase"/> publishes the factory for the duration of one Execute call.
    /// It is thread-static (plugin instances can be shared across threads) and saved/restored so
    /// a nested plugin execution on the same thread cannot clear the outer one's value.
    /// </summary>
    public static class ElevatedService
    {
        [ThreadStatic]
        private static IOrganizationServiceFactory _factory;

        /// <summary>Sets the factory for this thread; returns the previous one to restore.</summary>
        internal static IOrganizationServiceFactory Enter(IOrganizationServiceFactory factory)
        {
            var previous = _factory;
            _factory = factory;
            return previous;
        }

        internal static void Exit(IOrganizationServiceFactory previous) => _factory = previous;

        /// <summary>
        /// A SYSTEM-context service when running inside a plugin; otherwise
        /// <paramref name="fallback"/> (unit tests, or code called outside PluginBase).
        /// </summary>
        public static IOrganizationService OrElse(IOrganizationService fallback)
            => _factory?.CreateOrganizationService(null) ?? fallback;

        /// <summary>
        /// SYSTEM-context service for WRITES, allowed in one case only: a financial posting
        /// (Ledgers, TDP / funding updates, Distributions) that runs AFTER the plugin has itself
        /// authorized the acting user (<c>context.InitiatingUserId</c>) for the action. Users get
        /// no Create on <c>book_ledger</c>; this is how an approved action may still post one.
        /// Same service as <see cref="OrElse"/>; the separate name keeps write sites searchable.
        /// </summary>
        public static IOrganizationService ForAuthorizedPosting(IOrganizationService fallback)
            => OrElse(fallback);

        /// <summary>
        /// SYSTEM-context service for WRITES of plugin-owned derived columns only — today the
        /// <c>book_requirementupdatedon</c> "touch" stamp that re-fires a child row's name builder
        /// after its parent's <c>book_name</c> changed. The user's own change (the parent rename)
        /// was already authorized by the platform; the child write carries no user-entered value
        /// and no money. Needed because State roles have no Write on
        /// <c>book_prioritizationfunding</c> and NPM writes <c>book_requirementdetailfunding</c> at
        /// Local depth only, so a calling-user touch would fail (and block the parent save when
        /// the step is Sync). Never route a business-field write through this.
        /// Same service as <see cref="OrElse"/>; the separate name keeps write sites searchable.
        /// </summary>
        public static IOrganizationService ForDerivedFieldSync(IOrganizationService fallback)
            => OrElse(fallback);

        /// <summary>
        /// SYSTEM-context service for WRITES of system-generated workflow records — today the
        /// Unfunded Requests that <c>UnfundedRequestGenerator</c> creates or reactivates when a
        /// funding row's unfunded amount goes above zero. The triggering change (a funding
        /// amount) was already authorized by the platform; the UFR carries no user-entered
        /// value and no money (its amount is a formula column). Replaces the generation flows,
        /// which ran as the flow owner. Never route a user-entered business field through this.
        /// Same service as <see cref="OrElse"/>; the separate name keeps write sites searchable.
        /// </summary>
        public static IOrganizationService ForGeneratedRecords(IOrganizationService fallback)
            => OrElse(fallback);

        /// <summary>
        /// SYSTEM-context service for WRITES that follow from a UFR decision the acting user was
        /// authorized to make: the UFR's outcome / narrative / deactivation and the Prioritization
        /// amounts the decision sets. The decision column itself is column-secured (and role-checked
        /// for FY27+ by <c>UnfundedRequestProcess</c>), but State Approvers and NPMs have no update
        /// right on <c>book_outcome</c>, nor State Approvers on <c>book_validatedamount</c>, so a
        /// calling-user write would block the decision. Same service as <see cref="OrElse"/>.
        /// </summary>
        public static IOrganizationService ForAuthorizedDecision(IOrganizationService fallback)
            => OrElse(fallback);
    }
}
