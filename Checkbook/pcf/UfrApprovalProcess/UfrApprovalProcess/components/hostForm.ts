// The model-driven form this control sits on. Xrm.Page is the only way to it from a PCF. Outside a
// form (test harness) or on another record, both functions do nothing.

interface FormData {
  entity: { getId(): string; getIsDirty(): boolean };
  save(): PromiseLike<unknown>;
  refresh(save: boolean): PromiseLike<unknown>;
}

const bare = (id: string): string => id.replace(/[{}]/g, "").toLowerCase();

function formOf(recordId: string): FormData | null {
  try {
    const data = (window as unknown as { Xrm?: { Page?: { data?: FormData } } }).Xrm?.Page?.data;
    return data && bare(data.entity.getId()) === bare(recordId) ? data : null;
  } catch {
    return null;
  }
}

/** Saves what the user typed on the form, so the dialog shows it. Throws when the form cannot be saved. */
export async function saveForm(recordId: string): Promise<void> {
  const form = formOf(recordId);
  if (form?.entity.getIsDirty()) await form.save();
}

/** Shows values saved outside the form. Never discards unsaved changes. */
export async function refreshForm(recordId: string): Promise<void> {
  const form = formOf(recordId);
  if (!form || form.entity.getIsDirty()) return;
  try {
    await form.refresh(false);
  } catch {
    // The decision is saved; only the form's own fields stay old until the page is reloaded.
  }
}
