import { EffectLines, EnvTable, EnvTableRow } from "@bitplane/ui/patterns";
import {
  draftValue,
  envRows,
  type Path,
  renameEnv,
  tomlText,
  withEdit,
} from "../../../backend/settings/draft";
import { effectTone, type FormProps, isInvalid, refusal, show, warningsAt } from "./fieldProps";

export function EnvField({
  form,
  table,
  effective,
  next,
}: {
  form: FormProps;
  table: Path;
  effective: Record<string, string | null>;
  next: Record<string, string | null>;
}) {
  const { doc, edits, settings, locked, update } = form;
  return (
    <EnvTable
      label={`[${table.join(".")}]`}
      onAdd={
        locked
          ? undefined
          : (added) =>
              draftValue(doc, edits, [...table, added]) === undefined &&
              update(withEdit(doc, edits, [...table, added], ""))
      }
    >
      {envRows(doc, edits, table).map((row) => {
        const path = [...table, row.name];
        const warnings = row.edited ? [] : warningsAt(settings, path);
        const now = effective[row.name];
        const after = next[row.name];
        const pending = !row.edited && JSON.stringify(now) !== JSON.stringify(after);
        return (
          <EnvTableRow
            key={row.name}
            name={row.name}
            value={
              row.value === false
                ? null
                : typeof row.value === "string"
                  ? row.value
                  : tomlText(row.value)
            }
            tone={effectTone({ warn: warnings.length > 0 || isInvalid(form, path), pending })}
            error={refusal(form, path)}
            effect={
              <EffectLines
                now={show(now)}
                next={show(after)}
                unsaved={row.edited}
                warnings={warnings}
              />
            }
            edited={row.edited}
            locked={locked}
            onRename={(to) => update(renameEnv(doc, edits, table, row.name, to))}
            onChange={(value) => update(withEdit(doc, edits, path, value))}
            onToggleUnset={() =>
              update(withEdit(doc, edits, path, row.value === false ? "" : false))
            }
            onRemove={() => update(withEdit(doc, edits, path, undefined))}
          />
        );
      })}
    </EnvTable>
  );
}
