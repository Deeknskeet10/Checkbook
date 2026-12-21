using System;
using System.Text;
using Microsoft.Xrm.Sdk;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// Resume marker for <c>book_GenerateUnfundedRequests</c> (wire name <c>NextToken</c>).
    /// Format: <c>v1|{mode}|{fiscalYear or empty}|{pageNumber}|{base64 paging cookie}</c>.
    /// The mode and FY are baked in so a token from one run can't be fed to another.
    /// </summary>
    internal sealed class UfrBackfillCursor
    {
        private const string Version = "v1";

        public string Mode { get; }
        public int? FiscalYear { get; }
        public int PageNumber { get; }
        public string PagingCookie { get; }

        public UfrBackfillCursor(string mode, int? fiscalYear, int pageNumber, string pagingCookie)
        {
            Mode = mode;
            FiscalYear = fiscalYear;
            PageNumber = pageNumber;
            PagingCookie = pagingCookie;
        }

        public static UfrBackfillCursor Start(string mode, int? fiscalYear)
            => new UfrBackfillCursor(mode, fiscalYear, 1, null);

        public UfrBackfillCursor Next(string pagingCookie)
            => new UfrBackfillCursor(Mode, FiscalYear, PageNumber + 1, pagingCookie);

        public string Serialize()
        {
            var cookie = string.IsNullOrEmpty(PagingCookie)
                ? string.Empty
                : Convert.ToBase64String(Encoding.UTF8.GetBytes(PagingCookie));
            return string.Join("|", Version, Mode,
                FiscalYear.HasValue ? FiscalYear.Value.ToString() : string.Empty,
                PageNumber.ToString(), cookie);
        }

        /// <summary>
        /// Empty token → fresh start. Otherwise the token must come from a run with the same
        /// mode and fiscal year.
        /// </summary>
        public static UfrBackfillCursor Parse(string token, string mode, int? fiscalYear)
        {
            if (string.IsNullOrWhiteSpace(token)) return Start(mode, fiscalYear);

            var parts = token.Split('|');
            if (parts.Length != 5 || parts[0] != Version || !int.TryParse(parts[3], out var page) || page < 1)
                throw new InvalidPluginExecutionException(
                    "NextToken is not valid. Start again with an empty NextToken.");

            int? tokenFy = string.IsNullOrEmpty(parts[2]) ? (int?)null : int.Parse(parts[2]);
            if (!string.Equals(parts[1], mode, StringComparison.Ordinal) || tokenFy != fiscalYear)
                throw new InvalidPluginExecutionException(
                    $"NextToken belongs to a different run (Mode {parts[1]}, FiscalYear " +
                    $"{(tokenFy.HasValue ? tokenFy.Value.ToString() : "all")}). " +
                    "Pass the same Mode and FiscalYear, or start again with an empty NextToken.");

            var cookie = string.IsNullOrEmpty(parts[4])
                ? null
                : Encoding.UTF8.GetString(Convert.FromBase64String(parts[4]));
            return new UfrBackfillCursor(mode, fiscalYear, page, cookie);
        }
    }
}
