import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApiCall } from "../api";
import {
  applyPresetMapping,
  csvImportFields,
  importFieldLabel,
  type CsvColumnMapping,
  type CsvMappingPreset,
} from "../utils/csvImport";

export default function CsvMappingPresetsModal({
  mapping,
  headers,
  onApply,
  onClose,
}: {
  mapping: CsvColumnMapping;
  headers: string[];
  onApply: (mapping: CsvColumnMapping) => void;
  onClose: () => void;
}) {
  const apiCall = useApiCall();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [presets, setPresets] = useState<CsvMappingPreset[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const selected = presets.find((preset) => preset.id === selectedId);
  const missingColumns = [...new Set(
    Object.values(selected?.mapping || {}).flat().filter((column) => column && !headers.includes(column)),
  )];

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await apiCall("/api/spendings/import-presets");
        if (active) setPresets(data.presets);
      } catch (error) {
        console.error("[csv presets] Load failed", error);
        if (active) setError(error instanceof Error ? error.message : "Failed to load presets.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [apiCall]);

  const save = async (update: boolean) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await apiCall(
        update && selected ? `/api/spendings/import-presets/${encodeURIComponent(selected.id)}` : "/api/spendings/import-presets",
        { method: update ? "PUT" : "POST", body: JSON.stringify({ name: name.trim(), mapping }) },
      );
      const preset: CsvMappingPreset = data.preset;
      setPresets((prev) => [...prev.filter((item) => item.id !== preset.id), preset]);
      setSelectedId(preset.id);
      setName(preset.name);
      setConfirmDelete(false);
      setNotice(update ? "Preset updated with the current mappings." : "Preset saved.");
    } catch (error) {
      console.error("[csv presets] Save failed", error);
      setError(error instanceof Error ? error.message : "Failed to save preset.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiCall(`/api/spendings/import-presets/${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      setPresets((prev) => prev.filter((item) => item.id !== selected.id));
      setSelectedId("");
      setName("");
      setConfirmDelete(false);
      setNotice("Preset deleted.");
    } catch (error) {
      console.error("[csv presets] Delete failed", error);
      setError(error instanceof Error ? error.message : "Failed to delete preset.");
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <dialog ref={dialogRef} className="modal" aria-labelledby="csv-presets-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="modal-box w-[calc(100%-1rem)] max-w-xl max-h-[calc(100dvh-2rem)]">
        <h3 id="csv-presets-title" className="text-lg font-semibold">Mapping presets</h3>
        <p className="mt-2 text-sm text-base-content/70">
          Save column mappings to your account for use in any group. Member assignments are not saved.
        </p>
        {error && <div role="alert" className="alert alert-error mt-4">{error}</div>}
        {notice && <p role="status" className="mt-4 text-sm text-success">{notice}</p>}
        {loading ? <p role="status" className="mt-4">Loading presets...</p> : (
          <fieldset disabled={busy} className="fieldset mt-4 gap-3">
            <label className="flex flex-col gap-2">
              <span>Saved preset</span>
              <select className="select w-full" value={selectedId} onChange={(event) => {
                const id = event.target.value;
                setSelectedId(id);
                setName(presets.find((preset) => preset.id === id)?.name || "");
                setConfirmDelete(false);
                setNotice("");
              }}>
                <option value="">New preset</option>
                {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
              </select>
            </label>
            {presets.length === 0 && <p className="text-sm text-base-content/70">No saved presets yet.</p>}
            {selected && (
              <div className="rounded-box border border-base-300 p-3">
                <h4 className="font-medium">Saved mappings</h4>
                <dl className="mt-2 space-y-1 text-sm">
                  {csvImportFields.map((field) => (
                    <div key={field} className="flex flex-wrap gap-x-2">
                      <dt className="font-medium">{importFieldLabel(field)}:</dt>
                      <dd className="break-all">{[selected.mapping[field]].flat().filter(Boolean).join(", ") || "Not mapped"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {missingColumns.length > 0 && (
              <p role="status" className="alert alert-warning text-sm">
                Columns missing from this file: {missingColumns.join(", ")}. These mappings will be cleared when you use this preset.
              </p>
            )}
            <label className="flex flex-col gap-2">
              <span>Preset name</span>
              <input className="input w-full" value={name} maxLength={80}
                onChange={(event) => setName(event.target.value)} placeholder="e.g. Bank statement" />
            </label>
            <p className="text-sm text-base-content/70">
              Saving or updating uses the current mappings in the import dialog. Update also saves the edited name.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={() => void save(false)}>Save as new</button>
              <button type="button" className="btn" disabled={!selected || !name.trim()} onClick={() => void save(true)}>Update preset</button>
              <button type="button" className="btn btn-error btn-outline" disabled={!selected} onClick={() => setConfirmDelete(true)}>Delete preset</button>
            </div>
            {confirmDelete && selected && (
              <div className="rounded-box border border-error p-3">
                <p className="text-sm">Delete "{selected.name}"? This cannot be undone.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-error" onClick={() => void remove()}>Confirm delete</button>
                  <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>Keep preset</button>
                </div>
              </div>
            )}
          </fieldset>
        )}
        <div className="modal-action flex-wrap">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" disabled={!selected || busy || loading}
            onClick={() => {
              if (!selected) return;
              onApply(applyPresetMapping(headers, selected.mapping));
              onClose();
            }}>Use preset</button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
