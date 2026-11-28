import type { GroupMember, Transaction } from "../types";
import { memberName, splitLabel, SUPPORTED_CURRENCIES } from "../utils/spending";
import { parseTags, serializeTags } from "../utils/tags";

interface Props {
  transaction: Transaction;
  members: GroupMember[];
  categories: string[];
  saving: boolean;
  selected: boolean;
  splitSummary: string;
  onSelect: (selected: boolean) => void;
  onChange: (patch: Partial<Transaction>) => void;
  onSave: (patch: Partial<Transaction>) => void;
  onSplit: () => void;
  onNewCategory: () => void;
  onNewTag: () => void;
  onDelete: () => void;
}

export default function MobileTransactionCard({
  transaction,
  members,
  categories,
  saving,
  selected,
  splitSummary,
  onSelect,
  onChange,
  onSave,
  onSplit,
  onNewCategory,
  onNewTag,
  onDelete,
}: Props) {
  return (
    <article className="rounded-box border border-base-300 p-3">
      <label className="fieldset gap-1">
        <span className="text-sm font-medium">Name</span>
        <input
          type="text"
          className="input w-full min-w-0 text-base"
          aria-label="Name"
          value={transaction.name}
          placeholder="Dinner"
          onChange={(event) => onChange({ name: event.target.value })}
          onBlur={(event) => onSave({ name: event.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-3 mt-2">
        <label className="fieldset min-w-0 gap-1">
          <span className="text-sm font-medium">Amount</span>
          <input
            className="input w-full min-w-0 text-base"
            aria-label="Amount"
            type="number"
            step="0.01"
            inputMode="decimal"
            value={transaction.amount || ""}
            placeholder="0.00"
            onChange={(event) =>
              onChange({ amount: Number(event.target.value || 0) })
            }
            onBlur={(event) =>
              onSave({ amount: Number(event.target.value || 0) })
            }
          />
        </label>
        <div className="fieldset min-w-0 gap-1">
          <span className="text-sm font-medium">Split by</span>
          <button
            type="button"
            className="btn h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left font-normal"
            aria-label={`Split: ${splitLabel(transaction, members)}`}
            onClick={onSplit}
          >
            {splitSummary}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 mt-2">
        <label className="fieldset min-w-0 gap-1">
          <span className="text-sm font-medium">Date</span>
          <input
            className="input w-full min-w-0 px-2 text-base"
            aria-label="Date"
            type="date"
            value={transaction.transactionDate}
            onChange={(event) =>
              onChange({ transactionDate: event.target.value })
            }
            onBlur={(event) => onSave({ transactionDate: event.target.value })}
          />
        </label>
        <label className="fieldset min-w-0 gap-1">
          <span className="text-sm font-medium">Currency</span>
          <select
            className="select w-full min-w-0 text-base"
            aria-label="Currency"
            value={transaction.currency}
            onChange={(event) => onSave({ currency: event.target.value })}
          >
            {SUPPORTED_CURRENCIES.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      </div>
      <details className="mt-3 border-t border-base-300 pt-1">
        <summary className="cursor-pointer min-h-11 py-3 text-sm font-medium">
          Other settings
        </summary>
        <div className="flex flex-col gap-3 pb-2">
          <label className="fieldset gap-1">
            <span className="text-sm font-medium">Paid by</span>
            <select
              className="select w-full text-base"
              aria-label="Paid by"
              value={transaction.paidById}
              onChange={(event) => onSave({ paidById: event.target.value })}
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {memberName(member)}
                </option>
              ))}
            </select>
          </label>
          <label className="fieldset gap-1">
            <span className="text-sm font-medium">Category</span>
            <select
              className="select w-full text-base"
              aria-label="Category"
              value={transaction.category}
              onChange={(event) => {
                if (event.target.value === "add-new") onNewCategory();
                else onSave({ category: event.target.value });
              }}
            >
              <option value="">Select category</option>
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
              <option value="add-new">+ Add new category</option>
            </select>
          </label>
          <label className="fieldset gap-1">
            <span className="text-sm font-medium">Description</span>
            <textarea
              className="textarea w-full text-base"
              aria-label="Description"
              value={transaction.description}
              onChange={(event) => onChange({ description: event.target.value })}
              onBlur={(event) => onSave({ description: event.target.value })}
            />
          </label>
          <label className="fieldset gap-1">
            <span className="text-sm font-medium">Tags</span>
            <input
              className="input w-full text-base"
              aria-label="Tags"
              value={transaction.tags}
              onChange={(event) => onChange({ tags: event.target.value })}
              onBlur={(event) =>
                onSave({ tags: serializeTags(parseTags(event.target.value)) })
              }
            />
            <span className="text-xs text-base-content/70">
              Separate tags with commas. Quote tags containing a comma.
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            {parseTags(transaction.tags).map((tag, index) => (
              <span
                key={`${tag}-${index}`}
                className="badge badge-outline h-auto min-h-6 max-w-full whitespace-normal break-words"
              >
                {tag}
              </span>
            ))}
            <button
              type="button"
              className="btn btn-sm min-h-11"
              onClick={onNewTag}
            >
              Add new tag
            </button>
          </div>
          <div className="flex justify-end border-t border-base-300 pt-2">
            <button
              type="button"
              className="btn btn-ghost min-h-11 text-error"
              onClick={onDelete}
            >
              Delete
            </button>
          </div>
        </div>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 pt-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={selected}
            onChange={(event) => onSelect(event.target.checked)}
          />
          Select
        </label>
        <span className="text-xs text-base-content/70" aria-live="polite">
          {saving ? "Saving…" : "Saved"}
        </span>
      </div>
    </article>
  );
}
