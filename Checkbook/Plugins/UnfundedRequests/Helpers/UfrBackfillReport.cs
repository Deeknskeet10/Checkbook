using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// Per-call counters and sample record ids for <c>book_GenerateUnfundedRequests</c>,
    /// returned as one JSON string (response property <c>Summary</c>). One string instead of
    /// one response property per counter: new counters need no Custom API metadata change,
    /// and Dataverse never lets a response property be deleted cleanly (see the
    /// ContinuationToken note in Distributions/REGISTRATION.md).
    ///
    /// Counts are per call; the caller adds them up across NextToken passes.
    /// </summary>
    internal sealed class UfrBackfillReport
    {
        /// <summary>Most sample ids kept per counter, per call.</summary>
        private const int SampleLimit = 25;

        private readonly List<string> _order = new List<string>();
        private readonly Dictionary<string, int> _counts = new Dictionary<string, int>();
        private readonly Dictionary<string, List<Guid>> _samples = new Dictionary<string, List<Guid>>();

        public int Pages { get; set; }

        /// <summary>Adds 1 to <paramref name="counter"/>.</summary>
        public void Count(string counter)
        {
            if (!_counts.ContainsKey(counter))
            {
                _counts[counter] = 0;
                _order.Add(counter);
            }
            _counts[counter]++;
        }

        /// <summary>Adds 1 to <paramref name="counter"/> and keeps <paramref name="id"/> as a sample.</summary>
        public void Count(string counter, Guid id)
        {
            Count(counter);
            if (!_samples.TryGetValue(counter, out var list))
                _samples[counter] = list = new List<Guid>();
            if (list.Count < SampleLimit) list.Add(id);
        }

        public int Get(string counter) => _counts.TryGetValue(counter, out var n) ? n : 0;

        /// <param name="actionIds">Dry run: every row in this call the write would act on (uncapped).</param>
        public string ToJson(string mode, bool dryRun, int? fiscalYear, string sampleEntity, IList<Guid> actionIds)
        {
            var sb = new StringBuilder();
            sb.Append('{');
            sb.Append("\"mode\":\"").Append(mode).Append("\",");
            sb.Append("\"dryRun\":").Append(dryRun ? "true" : "false").Append(',');
            sb.Append("\"fiscalYear\":").Append(fiscalYear.HasValue ? fiscalYear.Value.ToString(CultureInfo.InvariantCulture) : "null").Append(',');
            sb.Append("\"pages\":").Append(Pages.ToString(CultureInfo.InvariantCulture)).Append(',');
            sb.Append("\"sampleEntity\":\"").Append(sampleEntity).Append("\",");

            sb.Append("\"counts\":{");
            for (var i = 0; i < _order.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append('"').Append(_order[i]).Append("\":")
                  .Append(_counts[_order[i]].ToString(CultureInfo.InvariantCulture));
            }
            sb.Append("},");

            sb.Append("\"samples\":{");
            var first = true;
            foreach (var key in _order)
            {
                if (!_samples.TryGetValue(key, out var ids)) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(key).Append("\":[");
                for (var j = 0; j < ids.Count; j++)
                {
                    if (j > 0) sb.Append(',');
                    sb.Append('"').Append(ids[j].ToString("D")).Append('"');
                }
                sb.Append(']');
            }
            sb.Append("},");

            sb.Append("\"actionIds\":[");
            for (var a = 0; actionIds != null && a < actionIds.Count; a++)
            {
                if (a > 0) sb.Append(',');
                sb.Append('"').Append(actionIds[a].ToString("D")).Append('"');
            }
            sb.Append("]}");
            return sb.ToString();
        }
    }
}
