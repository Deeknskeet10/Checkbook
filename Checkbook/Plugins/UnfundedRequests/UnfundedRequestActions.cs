// FY2026 SUNSET: after June 1, 2027 an edit can remove the FY2026 process — see UnfundedRequestActionsLegacy.cs.
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// FY27+ State and NPM decisions on a UFR, through <c>book_prioritization</c>.
    /// Behaviour and registration: <see cref="UnfundedRequestActionsBase"/>.
    /// </summary>
    public class UnfundedRequestActions : UnfundedRequestActionsBase
    {
        protected override string PrioritizationLookup => UnfundedRequestsAttributes.Prioritization;

        protected override bool Handles(Entity ufr) => !UfrRules.IsLegacyUfr(ufr);
    }
}
