# Import a CSV file

A CSV file is a plain-text table exported by a spreadsheet or another app. Importing can save time when you already have a list of expenses.

## Import step by step

1. Open the destination group and choose **Import CSV**.
2. Select your file.
3. Match your file's columns to the app's fields. **Amount** must be matched.
4. Review the preview, including dates, currencies, payer, and split.
5. Choose **Import** when the preview is correct.

![The CSV import dialog with column matching and a transaction preview](/screenshots/csv-import.png)

Scroll down to check the preview before choosing **Import**.

![The CSV preview showing the amounts, currencies, and splits that will be imported](/screenshots/csv-preview.png)

If a row is not valid, correct the original file or its column matching before continuing. Do not assume that uploading a file means every row will be imported.

## Save and reuse mapping presets

Choose **Mapping presets** in the import dialog to open the preset manager on top.
Enter a name and choose **Save as new** to save the current column mappings to your
account. Presets are available across your groups and devices; group-specific
member assignments are not included.

Select a saved preset and choose **Use preset** to apply it to the current file.
Columns absent from the file are listed before applying and their mappings are
cleared, so review the preview and map **Amount** before importing.

To change a preset, adjust mappings in the import dialog, reopen **Mapping presets**,
select the preset, optionally edit its name, and choose **Update preset**.
Choose **Delete preset**, then **Confirm delete** to remove it permanently.
Saving a preset does not import any transactions. Preset management requires internet.

## Prepare the file

Use clear headings and consistent dates. Make payer and split-person names or email addresses match people in the group.

For an initial trial, use a small file:

```csv
Name,Amount,Currency,Date,Category,Tags
Dinner,60,USD,2026-11-27,Food,Weekend
Train tickets,30,USD,2026-11-28,Travel,Weekend
```

## Tags containing commas

The tag itself needs quotes, and a CSV cell escapes quotes by doubling them:

```csv
Name,Amount,Tags
Tickets,30,"""Paris, Amsterdam"", London"
```

This imports the tags `Paris, Amsterdam` and `London`.

CSV imports require internet. Sync pending changes first, and review the expense list afterward to avoid importing the same purchases again.
