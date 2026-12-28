import { useEffect, useRef, useState } from "react";
import { docsUrl } from "../utils/docs";

const steps = [
  { title: "Welcome to Open Expense Splitter", text: "Create a group for a trip, household, or shared activity. Invite friends, or add temporary members who can join later.", help: "groups" },
  { title: "Who paid and who shares?", text: "Paid by identifies the payer. Split identifies who shares the cost. Choose equal shares, percentages totaling 100%, or exact amounts totaling the expense. Changing the split currency changes the expense currency without converting its value.", help: "splitting" },
  { title: "Import existing expenses", text: "Open a group and choose Import CSV. Map Amount and any other columns, or reuse a mapping preset. Select day/month or month/day. Missing years use the current local year; missing dates use today's local date captured when you open the file.", help: "csv-import" },
  { title: "Review before importing", text: "Select default participants for rows without split people. Explicit split people take precedence; the payer is separate. Check the preview and resolve any errors before Import. CSV imports require internet. You can reopen this guide from the user profile menu.", help: "csv-import" },
];

export default function OnboardingGuide({ onComplete, restoreFocus }: {
  onComplete: () => Promise<void>;
  restoreFocus?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (restoreFocus) restoreFocus();
      else if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [restoreFocus]);
  useEffect(() => { headingRef.current?.focus(); }, [step]);
  const finish = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onComplete();
    } catch (error) {
      console.error("[onboarding] Completion failed:", error);
      setError(error instanceof Error ? error.message : "Could not save guide completion. Try again.");
      setSaving(false);
    }
  };
  return <dialog ref={dialogRef} className="modal" aria-labelledby="guide-title" aria-describedby="guide-description"
    onCancel={(event) => { event.preventDefault(); void finish(); }}>
    <div className="modal-box max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <p className="text-sm text-base-content/70 mb-2">Getting started · {step + 1} of {steps.length}</p>
      <h2 id="guide-title" ref={headingRef} tabIndex={-1} className="text-xl font-semibold">{steps[step].title}</h2>
      <p id="guide-description" className="mt-4 leading-relaxed">{steps[step].text}</p>
      <a className="link inline-block mt-4 text-base-content" href={docsUrl(`help/${steps[step].help}.html`)} target="_blank" rel="noopener noreferrer">Read the full help (new tab)</a>
      {error && <p role="alert" className="alert alert-error mt-4">{error}</p>}
      <div className="modal-action flex-wrap">
        <button type="button" className="btn btn-ghost min-h-11" disabled={saving} onClick={() => void finish()}>Skip guide</button>
        {step > 0 && <button type="button" className="btn min-h-11" disabled={saving} onClick={() => setStep(step - 1)}>Back</button>}
        {step < steps.length - 1
          ? <button type="button" className="btn btn-primary min-h-11" disabled={saving} onClick={() => setStep(step + 1)}>Next</button>
          : <button type="button" className="btn btn-primary min-h-11" disabled={saving} onClick={() => void finish()}>{saving ? "Saving..." : "Done"}</button>}
      </div>
    </div>
  </dialog>;
}
