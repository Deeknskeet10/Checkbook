using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.Validation
{
    /// <summary>
    /// The per-record Funding Lock (book_fundinglock on Requirement and Prioritization).
    /// While it is on, no funded amount under that record can change, so a finished spend
    /// plan cannot drift away from its funding.
    ///
    /// Applies to EVERY path, including Realignment, Turn-In, State Swap and Distribution
    /// processing (their steps are synchronous, so a blocked approval rolls back whole),
    /// and to every user, System Administrators included: unlock first, then change.
    ///
    /// Locking a Requirement covers all its Requirement Funding (every fiscal year),
    /// Requirement Detail funding and Prioritizations. Locking a Prioritization covers its
    /// funding rows and Itemized Details.
    ///
    /// Only the lock roles can turn the field on or off.
    ///
    /// Not the same as book_LockManualFundedEdits (FundedAmountLockBase), the global
    /// switch that only stops manual reductions.
    /// </summary>
    /// <remarks>
    /// Register (Pre-Operation, Sync, no images) Create, Update and Delete on:
    ///   book_requirements             Update filter: book_fundinglock, statecode
    ///   book_prioritization           book_fundinglock, book_newfundedamounttdp,
    ///                                 book_requirement, book_requirementfunding,
    ///                                 book_approvalstatus, statecode
    ///   book_prioritizationfunding    book_fundedamount, book_prioritization,
    ///                                 book_requirementfunding, statecode
    ///   book_itemizeddetails          book_fundedamount, book_prioritization, statecode
    ///   book_requirementdetailfunding book_fundedamount, book_requirementfunding,
    ///                                 book_requirementdetail, statecode
    ///   book_requirementfunding       book_newfundedamount, book_requirement, statecode
    /// </remarks>
    public class FundingLockGuard : PluginBase
    {
        private const decimal Tolerance = 0.005m;
        private const string LockField = "book_fundinglock";
        private const string NameField = "book_name";

        private static readonly string[] LockRoles =
        {
            RoleNames.CheckbookAdministrator,
            RoleNames.ResourceIntegrator,
            RoleNames.BudgetExecutor,
            RoleNames.SystemAdministrator,
        };

        /// <summary>What a table holds that the lock protects.</summary>
        private sealed class Funding
        {
            public string Amount;          // funded amount column; null on Requirement
            public string[] Links;         // lookups that lead to a Requirement / Prioritization
            public string[] RollupSources; // child tables whose roll-up may rewrite the amount
        }

        private static Funding For(string entityName)
        {
            switch (entityName)
            {
                case EntityNames.Requirements:
                    return new Funding { Links = new string[0] };
                case EntityNames.Prioritization:
                    return new Funding
                    {
                        Amount = PrioritizationAttributes.FundedAmountTDP,
                        Links = new[] { PrioritizationAttributes.Requirement, PrioritizationAttributes.RequirementFunding },
                        RollupSources = new[] { EntityNames.PrioritizationFunding, EntityNames.ItemizedDetails },
                    };
                case EntityNames.PrioritizationFunding:
                    return new Funding
                    {
                        Amount = PrioritizationFundingAttributes.FundedAmount,
                        Links = new[] { PrioritizationFundingAttributes.Prioritization, PrioritizationFundingAttributes.RequirementFunding },
                    };
                case EntityNames.ItemizedDetails:
                    return new Funding
                    {
                        Amount = ItemizedDetailsAttributes.FundedAmount,
                        Links = new[] { PrioritizationFundingAttributes.Prioritization },
                    };
                case EntityNames.RequirementDetailFunding:
                    return new Funding
                    {
                        Amount = RequirementDetailFundingAttributes.FundedAmount,
                        Links = new[] { RequirementDetailFundingAttributes.RequirementFunding, RequirementDetailFundingAttributes.RequirementDetail },
                    };
                case EntityNames.RequirementFunding:
                    return new Funding
                    {
                        Amount = RequirementFundingAttributes.FundedAmount,
                        Links = new[] { RequirementFundingAttributes.Requirement },
                        RollupSources = new[]
                        {
                            EntityNames.Prioritization, EntityNames.PrioritizationFunding,
                            EntityNames.RequirementDetailFunding, EntityNames.ItemizedDetails,
                        },
                    };
                default:
                    return null;
            }
        }

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            var message = context.MessageName;
            var table = context.PrimaryEntityName;
            var funding = For(table);
            if (funding == null)
                return;
            var isLockOwner = table == EntityNames.Requirements || table == EntityNames.Prioritization;

            var isCreate = message == "Create";
            var isDelete = message == "Delete";
            var isSetState = message == "SetState" || message == "SetStateDynamicEntity";
            if (!isCreate && !isDelete && !isSetState && message != "Update")
                return;

            var target = isCreate || message == "Update" ? GetTarget(context) : null;

            // Pre-Operation: the database still holds the old row.
            Entity stored = null;
            if (!isCreate)
            {
                var columns = funding.Links.ToList();
                if (funding.Amount != null) columns.Add(funding.Amount);
                if (isLockOwner) columns.AddRange(new[] { LockField, NameField });
                if (table == EntityNames.Prioritization) columns.Add(PrioritizationAttributes.ApprovalStatus);
                var id = context.PrimaryEntityId != Guid.Empty ? context.PrimaryEntityId : target.Id;
                stored = service.Retrieve(table, id, new ColumnSet(columns.ToArray()));
            }

            if (isLockOwner && target != null)
                GuardLockField(service, tracing, context, target, stored);

            var oldAmount = Amount(stored, funding);
            var newAmount = target != null && funding.Amount != null && target.Contains(funding.Amount)
                ? NumericHelper.ToDecimal(target[funding.Amount], 0m) : oldAmount;

            var deactivating = IsDeactivation(context, target, isSetState);
            bool changes, moved = false;
            if (isCreate)
                changes = Math.Abs(newAmount) > Tolerance;
            else if (isDelete || deactivating)
                // A locked record itself cannot be removed, funded or not.
                changes = Math.Abs(oldAmount) > Tolerance ||
                          (isLockOwner && stored.GetAttributeValue<bool>(LockField));
            else if (isSetState)
                changes = false;
            else
            {
                var amountChanges = Math.Abs(newAmount - oldAmount) > Tolerance &&
                                    !IsRollup(context, funding);
                moved = (Math.Abs(oldAmount) > Tolerance || Math.Abs(newAmount) > Tolerance) &&
                        funding.Links.Any(a => target.Contains(a) &&
                            target.GetAttributeValue<EntityReference>(a)?.Id != stored.GetAttributeValue<EntityReference>(a)?.Id);
                // Pulling a funded Prioritization out of NPM Review strips its funding.
                var pulledBack = table == EntityNames.Prioritization && oldAmount > Tolerance &&
                    stored.GetAttributeValue<OptionSetValue>(PrioritizationAttributes.ApprovalStatus)?.Value
                        == ApprovalStatusValues.FinalApproved &&
                    target.Contains(PrioritizationAttributes.ApprovalStatus) &&
                    target.GetAttributeValue<OptionSetValue>(PrioritizationAttributes.ApprovalStatus)?.Value
                        != ApprovalStatusValues.FinalApproved;
                changes = amountChanges || moved || pulledBack;
            }
            if (!changes)
                return;

            var lockedBy = FindLock(service, table, funding, stored ?? target, target);
            if (lockedBy == null && moved)
                lockedBy = FindLock(service, table, funding, Merge(stored, target), target);
            if (lockedBy == null)
                return;

            tracing.Trace($"FundingLockGuard: {message} on {table} blocked — {lockedBy} is locked.");
            throw new InvalidPluginExecutionException(
                $"Funding is locked on {lockedBy}, so this change cannot be saved. A Checkbook " +
                "Administrator, Resource Integrator or Budget Executor can turn Funding Lock off.");
        }

        /// <summary>Only the lock roles may turn Funding Lock on or off.</summary>
        private void GuardLockField(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity stored)
        {
            if (!target.Contains(LockField) || HasNonWrapperAncestor(context))
                return;
            var wanted = target.GetAttributeValue<bool>(LockField);
            if (wanted == (stored?.GetAttributeValue<bool>(LockField) ?? false))
                return; // a form re-sending the current value
            if (UserRoleHelper.HasAnyRole(service, tracing, context.InitiatingUserId, LockRoles))
                return;
            throw new InvalidPluginExecutionException(
                "Only a Checkbook Administrator, Resource Integrator, Budget Executor or System " +
                "Administrator can turn Funding Lock on or off.");
        }

        private static decimal Amount(Entity e, Funding funding)
            => e != null && funding.Amount != null && e.Contains(funding.Amount)
                ? NumericHelper.ToDecimal(e[funding.Amount], 0m) : 0m;

        private static bool IsDeactivation(IPluginExecutionContext context, Entity target, bool isSetState)
        {
            var state = isSetState
                ? context.InputParameters.Contains("State")
                    ? context.InputParameters["State"] as OptionSetValue : null
                : target?.GetAttributeValue<OptionSetValue>(CommonAttributes.StateCode);
            return context.MessageName != "Create" && state != null && state.Value == StateCodeValues.Inactive;
        }

        /// <summary>
        /// True when the write comes from a child row's roll-up. The child write was
        /// already checked, so the parent total may follow it.
        /// </summary>
        private static bool IsRollup(IPluginExecutionContext context, Funding funding)
        {
            if (funding.RollupSources == null)
                return false;
            for (var parent = context.ParentContext; parent != null; parent = parent.ParentContext)
                if (funding.RollupSources.Contains(parent.PrimaryEntityName))
                    return true;
            return false;
        }

        private static Entity Merge(Entity stored, Entity target)
        {
            var merged = new Entity(stored.LogicalName, stored.Id);
            foreach (var a in stored.Attributes) merged[a.Key] = a.Value;
            foreach (var a in target.Attributes) merged[a.Key] = a.Value;
            return merged;
        }

        // ── Lock lookup ──────────────────────────────────────────────────────

        /// <summary>The locked Requirement or Prioritization covering this row, or null.</summary>
        private static string FindLock(
            IOrganizationService service, string table, Funding funding, Entity row, Entity target)
        {
            if (table == EntityNames.Requirements)
                return StaysLocked(row, target) ? Label("Requirement", row) : null;

            if (table == EntityNames.Prioritization)
            {
                // Creating: the new row has no lock of its own yet, only its parents can.
                if (!ReferenceEquals(row, target) && StaysLocked(row, target))
                    return Label("Prioritization", row);
                return RequirementLock(service, row.GetAttributeValue<EntityReference>(PrioritizationAttributes.Requirement))
                    ?? RequirementOfFundingLock(service, row.GetAttributeValue<EntityReference>(PrioritizationAttributes.RequirementFunding));
            }

            foreach (var link in funding.Links)
            {
                var reference = row.GetAttributeValue<EntityReference>(link);
                if (reference == null)
                    continue;

                var found =
                    reference.LogicalName == EntityNames.Prioritization ? PrioritizationLock(service, reference)
                    : reference.LogicalName == EntityNames.RequirementFunding ? RequirementOfFundingLock(service, reference)
                    : reference.LogicalName == EntityNames.Requirements ? RequirementLock(service, reference)
                    : reference.LogicalName == EntityNames.RequirementDetails ? RequirementOfDetailLock(service, reference)
                    : null;
                if (found != null)
                    return found;
            }
            return null;
        }

        /// <summary>The record's own lock: stored, and not being turned off by this save.</summary>
        private static bool StaysLocked(Entity row, Entity target)
            => row.GetAttributeValue<bool>(LockField) &&
               (target == null || !target.Contains(LockField) || target.GetAttributeValue<bool>(LockField));

        private static string Label(string kind, Entity e)
        {
            var name = e.GetAttributeValue<string>(NameField);
            return string.IsNullOrEmpty(name) ? $"this {kind}" : $"{kind} \"{name}\"";
        }

        private static string PrioritizationLock(IOrganizationService service, EntityReference prioRef)
        {
            var prio = service.Retrieve(EntityNames.Prioritization, prioRef.Id, new ColumnSet(
                LockField, NameField,
                PrioritizationAttributes.Requirement, PrioritizationAttributes.RequirementFunding));
            if (prio.GetAttributeValue<bool>(LockField))
                return Label("Prioritization", prio);
            return RequirementLock(service, prio.GetAttributeValue<EntityReference>(PrioritizationAttributes.Requirement))
                ?? RequirementOfFundingLock(service, prio.GetAttributeValue<EntityReference>(PrioritizationAttributes.RequirementFunding));
        }

        private static string RequirementLock(IOrganizationService service, EntityReference requirement)
        {
            if (requirement == null)
                return null;
            var row = service.Retrieve(EntityNames.Requirements, requirement.Id, new ColumnSet(LockField, NameField));
            return row.GetAttributeValue<bool>(LockField) ? Label("Requirement", row) : null;
        }

        private static string RequirementOfFundingLock(IOrganizationService service, EntityReference funding)
        {
            if (funding == null)
                return null;
            var row = service.Retrieve(EntityNames.RequirementFunding, funding.Id,
                new ColumnSet(RequirementFundingAttributes.Requirement));
            return RequirementLock(service,
                row.GetAttributeValue<EntityReference>(RequirementFundingAttributes.Requirement));
        }

        private static string RequirementOfDetailLock(IOrganizationService service, EntityReference detail)
        {
            var row = service.Retrieve(EntityNames.RequirementDetails, detail.Id,
                new ColumnSet(RequirementDetailsAttributes.Requirement));
            return RequirementLock(service,
                row.GetAttributeValue<EntityReference>(RequirementDetailsAttributes.Requirement));
        }
    }
}
