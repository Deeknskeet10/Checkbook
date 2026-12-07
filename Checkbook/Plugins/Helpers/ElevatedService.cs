using System;
using Microsoft.Xrm.Sdk;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// SYSTEM-context organization service: cross-state reads, and authorized financial postings.
    ///
    /// Steps are registered as "Calling User", so a Virginia user saving a swap cannot read
    /// Maryland's Prioritization Funding (owned by Maryland's business unit) and a plain
    /// RetrieveMultiple returns nothing. <c>CreateOrganizationService(null)</c> runs as SYSTEM
    /// with no per-environment registration, so the behavior ships inside the DLL.
    ///
    /// <see cref="OrElse"/> is for reads whose results are then validated (e.g. "both lines belong to State A /
    /// State B on the swap"). Writes use <see cref="ForAuthorizedPosting"/>, and only after the plugin
    /// has authorized the acting user itself.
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
    }
}
