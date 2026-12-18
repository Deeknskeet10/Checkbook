using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// Reads Dataverse environment variables from plugin code.
    ///
    /// Each env variable has two records:
    ///   environmentvariabledefinition — schema + default value (always present)
    ///   environmentvariablevalue     — per-environment override (optional)
    ///
    /// Looks up the definition by <c>schemaname</c>, then prefers the override
    /// over the default. Missing definitions throw; missing overrides quietly
    /// fall back to the default.
    /// </summary>
    public static class EnvironmentVariableHelper
    {
        /// <summary>
        /// Returns the env-var value (override if present, else default).
        /// Throws when no definition matches the schema name.
        /// </summary>
        public static string GetValue(IOrganizationService service, string schemaName)
        {
            var (_, _, effectiveValue) = GetValueRecord(service, schemaName);
            return effectiveValue;
        }

        /// <summary>
        /// Returns the definition id, the override value record (null when no
        /// override exists), and the effective raw value. Use this instead of
        /// <see cref="GetValue"/> when the caller needs to write the variable
        /// back (create/update the override record).
        /// </summary>
        public static (Guid definitionId, Entity valueRecord, string effectiveValue) GetValueRecord(
            IOrganizationService service, string schemaName)
        {
            if (string.IsNullOrWhiteSpace(schemaName))
                throw new ArgumentException("Schema name is required.", nameof(schemaName));

            var defQuery = new QueryExpression("environmentvariabledefinition")
            {
                ColumnSet = new ColumnSet("environmentvariabledefinitionid", "defaultvalue"),
                TopCount = 1,
                Criteria = new FilterExpression(LogicalOperator.And)
                {
                    Conditions = { new ConditionExpression("schemaname", ConditionOperator.Equal, schemaName) },
                },
                NoLock = true,
            };
            var definition = service.RetrieveMultiple(defQuery).Entities.FirstOrDefault();
            if (definition == null)
                throw new InvalidPluginExecutionException(
                    $"Environment variable '{schemaName}' is not defined in this environment.");

            var valueQuery = new QueryExpression("environmentvariablevalue")
            {
                ColumnSet = new ColumnSet("environmentvariablevalueid", "value"),
                TopCount = 1,
                Criteria = new FilterExpression(LogicalOperator.And)
                {
                    Conditions =
                    {
                        new ConditionExpression(
                            "environmentvariabledefinitionid",
                            ConditionOperator.Equal,
                            definition.Id),
                    },
                },
                NoLock = true,
            };
            var overrideRecord = service.RetrieveMultiple(valueQuery).Entities.FirstOrDefault();

            var effective = overrideRecord != null
                ? overrideRecord.GetAttributeValue<string>("value")
                : definition.GetAttributeValue<string>("defaultvalue");

            return (definition.Id, overrideRecord, effective);
        }

        /// <summary>
        /// Reads an env var that holds a GUID (e.g. an LOA / OPR record id).
        /// Throws with a clear, actionable message if the value is missing or unparsable.
        /// </summary>
        public static Guid GetGuid(IOrganizationService service, string schemaName)
        {
            var raw = GetValue(service, schemaName);
            if (string.IsNullOrWhiteSpace(raw))
                throw new InvalidPluginExecutionException(
                    $"Environment variable '{schemaName}' is empty. Set its value to a record GUID.");

            if (!Guid.TryParse(raw.Trim(), out var id))
                throw new InvalidPluginExecutionException(
                    $"Environment variable '{schemaName}' value '{raw}' is not a valid GUID.");

            return id;
        }

        /// <summary>
        /// Reads a boolean env var. Missing / empty / unrecognized values return
        /// <paramref name="defaultIfMissing"/> instead of throwing so callers can
        /// treat the toggle as "off by default".
        /// Accepts "true"/"false", "yes"/"no", "1"/"0" (case-insensitive) — the
        /// exact wire format depends on how the value was written (maker portal
        /// vs. our own ToggleFundedAmountLock Custom API).
        /// </summary>
        public static bool GetBool(
            IOrganizationService service,
            string schemaName,
            bool defaultIfMissing = false)
        {
            return ParseBool(GetValue(service, schemaName), defaultIfMissing);
        }

        /// <summary>
        /// Reads a boolean env var that is allowed to not exist. Unlike
        /// <see cref="GetBool"/>, a missing DEFINITION returns
        /// <paramref name="defaultIfMissing"/> instead of throwing. Use this for
        /// optional switches that ship before anyone creates the variable
        /// (e.g. book_FreezePlannedSpendPlan).
        /// </summary>
        public static bool GetOptionalBool(
            IOrganizationService service,
            string schemaName,
            bool defaultIfMissing = false)
        {
            if (string.IsNullOrWhiteSpace(schemaName))
                throw new ArgumentException("Schema name is required.", nameof(schemaName));

            var defQuery = new QueryExpression("environmentvariabledefinition")
            {
                ColumnSet = new ColumnSet("environmentvariabledefinitionid"),
                TopCount = 1,
                Criteria = new FilterExpression(LogicalOperator.And)
                {
                    Conditions = { new ConditionExpression("schemaname", ConditionOperator.Equal, schemaName) },
                },
                NoLock = true,
            };
            if (service.RetrieveMultiple(defQuery).Entities.FirstOrDefault() == null)
                return defaultIfMissing;

            return GetBool(service, schemaName, defaultIfMissing);
        }

        /// <summary>
        /// Flips a Boolean env var by creating or updating its value (override)
        /// record, and returns the new state.
        /// </summary>
        public static bool ToggleBool(IOrganizationService service, ITracingService tracing, string schemaName)
        {
            var (definitionId, valueRecord, effectiveValue) = GetValueRecord(service, schemaName);
            var next = !ParseBool(effectiveValue);
            var nextValue = next ? "true" : "false";

            if (valueRecord == null)
            {
                service.Create(new Entity("environmentvariablevalue")
                {
                    ["environmentvariabledefinitionid"] =
                        new EntityReference("environmentvariabledefinition", definitionId),
                    ["value"] = nextValue,
                });
                tracing.Trace($"{schemaName}: created value record → {nextValue}.");
            }
            else
            {
                service.Update(new Entity("environmentvariablevalue", valueRecord.Id)
                {
                    ["value"] = nextValue,
                });
                tracing.Trace($"{schemaName}: updated value record → {nextValue}.");
            }

            return next;
        }

        /// <summary>
        /// Parses a boolean env-var wire value ("true"/"false", "yes"/"no",
        /// "1"/"0", case-insensitive). Anything else returns the default.
        /// </summary>
        public static bool ParseBool(string raw, bool defaultIfMissing = false)
        {
            if (string.IsNullOrWhiteSpace(raw))
                return defaultIfMissing;

            switch (raw.Trim().ToLowerInvariant())
            {
                case "true":
                case "yes":
                case "1":
                    return true;
                case "false":
                case "no":
                case "0":
                    return false;
                default:
                    return defaultIfMissing;
            }
        }
    }
}
