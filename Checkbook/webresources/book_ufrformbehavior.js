"use strict";
var Book = Book || {};
// Book.UFR — Unfunded Request form/BPF switching.
//
// Replaces crbc0_swapFormsUFR (old global → new handler):
//   SwitchUFRForm → Book.UFR.onLoad
//
// Picks the form from two facts about the UFR:
//   - Higher Level UFR filled → STATE side; empty → OPR side.
//   - Fiscal Year filled → FY27+, "(New)" forms; empty → FY26, original forms.
//
//                 FY26 (no Fiscal Year)    FY27+ (Fiscal Year set)
//   State side    UFR - State              UFR - State (New)
//   OPR side      UFR - OPR                UFR - OPR (New)
//
// The other three forms are then hidden from the form selector.
//
// FY26 UFRs run a BPF (State: UFR Acceptance, OPR: UFR Validation). On FY27+ the
// UfrApprovalProcess control replaces both, so the process bar is hidden.
//
// Rewritten from the deployed script to:
//   - use the executionContext/formContext API (no Xrm.Page),
//   - match forms by LABEL via formContext.ui.formSelector.items instead of
//     hardcoded form GUIDs,
//   - resolve BPF ids at runtime from their solution-stable unique names
//     instead of hardcoded process GUIDs,
//   - only call setActiveProcess when the target BPF isn't already active.
//
// If the forms or BPFs are ever renamed, adjust the constants below.
Book.UFR = (function () {

    // Form labels exactly as they appear in the form selector.
    var STATE_FORM_LABEL      = "UFR - State";
    var OPR_FORM_LABEL        = "UFR - OPR";
    var STATE_FORM_LABEL_FY27 = "UFR - State (New)";
    var OPR_FORM_LABEL_FY27   = "UFR - OPR (New)";
    var UFR_FORM_LABELS = [
        STATE_FORM_LABEL, OPR_FORM_LABEL, STATE_FORM_LABEL_FY27, OPR_FORM_LABEL_FY27
    ];

    // BPF unique names (workflow.uniquename — stable across environments).
    var STATE_BPF = "book_arngcheckbookufr";           // "ARNG Checkbook - UFR Acceptance"
    var OPR_BPF   = "book_arngcheckbookufrvalidation"; // "ARNG Checkbook - UFR Validation"

    var HIGHER_LEVEL_UFR = "book_higherlevelufr";
    var FISCAL_YEAR = "book_fiscalyear";

    function onLoad(executionContext) {
        var formContext = executionContext.getFormContext();

        var parentAttr = formContext.getAttribute(HIGHER_LEVEL_UFR);
        if (!parentAttr) return;

        var isStateSide = parentAttr.getValue() !== null;

        isFy27(formContext).then(function (fy27) {
            // Fiscal year unknown (lookup failed): leave the form as it is.
            if (fy27 === null) return;

            var targetFormLabel = fy27
                ? (isStateSide ? STATE_FORM_LABEL_FY27 : OPR_FORM_LABEL_FY27)
                : (isStateSide ? STATE_FORM_LABEL : OPR_FORM_LABEL);

            // navigate() reloads the page, so when we switch forms this handler
            // runs again on the target form and does the rest on that pass.
            if (switchToFormByLabel(formContext, targetFormLabel)) return;

            hideOtherForms(formContext, targetFormLabel);

            if (fy27) {
                if (formContext.ui.process) formContext.ui.process.setVisible(false);
                return;
            }
            ensureActiveProcess(formContext, isStateSide ? STATE_BPF : OPR_BPF);
        }).catch(function (error) {
            console.error("Book.UFR: form setup failed: " + (error && error.message));
        });
    }

    /** Resolves true for an FY27+ UFR, false for FY26, null when it cannot be read.
     *  Reads the record when Fiscal Year is not on the form. */
    function isFy27(formContext) {
        var fyAttr = formContext.getAttribute(FISCAL_YEAR);
        if (fyAttr) return Promise.resolve(fyAttr.getValue() !== null);

        var id = formContext.data.entity.getId();
        if (!id) return Promise.resolve(false);

        return Xrm.WebApi.retrieveRecord(
            "book_unfundedrequests", id.replace(/[{}]/g, ""), "?$select=" + FISCAL_YEAR
        ).then(function (ufr) {
            return ufr[FISCAL_YEAR] !== null && ufr[FISCAL_YEAR] !== undefined;
        }, function (error) {
            console.error("Book.UFR: fiscal year lookup failed: " + (error && error.message));
            return null;
        });
    }

    /** Navigates to the form with the given label. Returns true when a
     *  navigation was started, false when already there (or unavailable). */
    function switchToFormByLabel(formContext, label) {
        var selector = formContext.ui.formSelector;
        if (!selector) return false;

        var current = selector.getCurrentItem();
        if (current && current.getLabel() === label) return false;

        var target = null;
        selector.items.forEach(function (item) {
            if (!target && item.getLabel() === label) target = item;
        });

        if (!target) {
            // The user's roles may not expose the form — leave them where they are.
            console.warn("Book.UFR: form '" + label + "' is not available; staying on current form.");
            return false;
        }

        target.navigate();
        return true;
    }

    /** Hides the UFR forms that do not apply to this record from the form selector.
     *  Does nothing unless the record is on its own form, so a user whose roles
     *  do not expose that form can still switch. Other forms are not touched. */
    function hideOtherForms(formContext, label) {
        var selector = formContext.ui.formSelector;
        var current = selector && selector.getCurrentItem();
        if (!current || current.getLabel() !== label) return;

        selector.items.forEach(function (item) {
            var itemLabel = item.getLabel();
            if (itemLabel !== label && UFR_FORM_LABELS.indexOf(itemLabel) !== -1) {
                item.setVisible(false);
            }
        });
    }

    function ensureActiveProcess(formContext, bpfUniqueName) {
        var process = formContext.data && formContext.data.process;
        if (!process) return;

        var active = process.getActiveProcess();

        // Resolve the BPF definition id from its unique name (category 4 =
        // business process flow, type 1 = definition).
        Xrm.WebApi.retrieveMultipleRecords(
            "workflow",
            "?$select=workflowid,name" +
            "&$filter=uniquename eq '" + bpfUniqueName + "' and category eq 4 and type eq 1" +
            "&$top=1"
        ).then(function (result) {
            if (!result.entities.length) {
                console.warn("Book.UFR: BPF '" + bpfUniqueName + "' not found.");
                return;
            }
            var targetId = result.entities[0].workflowid.toLowerCase();

            if (active && active.getId() &&
                active.getId().replace(/[{}]/g, "").toLowerCase() === targetId) {
                return; // already on the right BPF
            }

            process.setActiveProcess(targetId, function (status) {
                if (status !== "success") {
                    console.warn("Book.UFR: setActiveProcess('" +
                        bpfUniqueName + "') returned " + status);
                }
            });
        }).catch(function (error) {
            console.error("Book.UFR: BPF lookup failed: " + (error && error.message));
        });
    }

    return { onLoad: onLoad };
})();
