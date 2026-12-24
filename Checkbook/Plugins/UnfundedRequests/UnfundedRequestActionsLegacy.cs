// ─────────────────────────────────────────────────────────────────────────────────────────────
// FY2026 SUNSET: any edit made after June 1, 2027 can remove the FY2026 process.
// To remove it: unregister this plugin's step, delete this file, then drop the FY2026
// (book_staterequirement) branches in the naming plugins, the formulas, the key and the flows.
// Nothing here expires on its own.
// ─────────────────────────────────────────────────────────────────────────────────────────────
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// FY26 State and NPM decisions on a UFR, through <c>book_staterequirement</c>.
    /// Behaviour and registration: <see cref="UnfundedRequestActionsBase"/>.
    /// </summary>
    public class UnfundedRequestActionsLegacy : UnfundedRequestActionsBase
    {
        protected override string PrioritizationLookup => UnfundedRequestsAttributes.StateRequirement;

        protected override bool Handles(Entity ufr) => UfrRules.IsLegacyUfr(ufr);
    }
}
