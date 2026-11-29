import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from "react";

const EmojiPicker = lazy(() => import("emoji-picker-react"));

interface Props {
  value: string;
  onChange: (emoji: string) => void;
  label: string;
  disabled?: boolean;
  clearable?: boolean;
}

export default function EmojiPickerField({
  value,
  onChange,
  label,
  disabled = false,
  clearable = false,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    // Handle Escape before the picker consumes it to hide only its own panel.
    const closeOnEscape = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (
        event.key === "Escape" &&
        event.target instanceof Node &&
        dialog?.contains(event.target)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        dialog.close();
      }
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  }, [open]);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="btn btn-sm btn-outline min-h-11 gap-2"
        aria-label={label}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          dialogRef.current?.showModal();
        }}
      >
        {value && (
          <span className="text-xl" aria-hidden="true">{value}</span>
        )}
        <span>{value ? "Change emoji" : "Choose emoji"}</span>
      </button>
      {clearable && value && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-label={`Remove ${label}`}
          disabled={disabled}
          onClick={() => onChange("")}
        >
          Remove
        </button>
      )}
      <dialog
        ref={dialogRef}
        className="modal"
        aria-labelledby={headingId}
        onClose={() => setOpen(false)}
      >
        <div className="modal-box max-w-sm p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id={headingId} className="font-semibold">
              {label}
            </h2>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              aria-label="Close emoji picker"
              onClick={() => dialogRef.current?.close()}
            >
              Close
            </button>
          </div>
          {open && (
            <Suspense fallback={<p role="status">Loading emoji picker...</p>}>
              <EmojiPicker
                width="100%"
                height={380}
                searchLabel="Search emojis"
                previewConfig={{ showPreview: false }}
                className="[--epr-bg-color:var(--color-base-100)] [--epr-text-color:var(--color-base-content)] [--epr-category-label-bg-color:var(--color-base-100)] [--epr-search-input-bg-color:var(--color-base-200)] [--epr-search-input-bg-color-active:var(--color-base-200)] [--epr-picker-border-color:var(--color-base-300)] [--epr-highlight-color:var(--color-primary)] [--epr-hover-bg-color:var(--color-base-200)] [--epr-focus-bg-color:var(--color-base-300)]"
                onEmojiClick={(emoji) => {
                  onChange(emoji.emoji);
                  dialogRef.current?.close();
                }}
              />
            </Suspense>
          )}
        </div>
        <button
          type="button"
          className="modal-backdrop"
          aria-label="Dismiss emoji picker"
          onClick={() => dialogRef.current?.close()}
        />
      </dialog>
    </div>
  );
}
