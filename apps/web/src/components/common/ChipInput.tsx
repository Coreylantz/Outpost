import { useId, useRef, useState } from "react";
import { maxCriteria as maxEntries, maxLabelLength } from "@job-hunter/contracts";

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

type ChipInputProps = {
  name: string;
  label: string;
  list: string;
  help: string;
  initial?: string[];
};
// Chips submit as hidden inputs that share the field's name, so text not yet added is saved too.
export function ChipInput({ name, label, list, help, initial = [] }: ChipInputProps) {
  const [chips, setChips] = useState(initial);
  const [announcement, setAnnouncement] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  function add() {
    const value = field.current!.value.trim();
    if (!value) return;
    if (chips.length >= maxEntries) {
      setAnnouncement("You can add up to " + maxEntries + ".");
      return;
    }
    field.current!.value = "";
    if (chips.some((chip) => same(chip, value))) {
      setAnnouncement(value + " is already added.");
      return;
    }
    setChips([...chips, value]);
    setAnnouncement("Added " + value + ".");
  }
  function remove(value: string) {
    setChips(chips.filter((chip) => chip !== value));
    setAnnouncement("Removed " + value + ".");
    field.current?.focus();
  }
  return (
    <div className="chips">
      <label htmlFor={id}>{label}</label>
      <div className="chip-entry">
        <input
          id={id}
          ref={field}
          name={name}
          maxLength={maxLabelLength}
          aria-describedby={id + "-help"}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
        />
        <button type="button" onClick={add}>
          Add<span className="visually-hidden"> to {list.toLocaleLowerCase()}</span>
        </button>
      </div>
      <p className="hint" id={id + "-help"}>
        {help} Press Enter or Add after each one. Up to {maxEntries}.
      </p>
      {Boolean(chips.length) && (
        <ul aria-label={list}>
          {chips.map((chip) => (
            <li key={chip}>
              {chip}
              <input type="hidden" name={name} value={chip} />
              {/* The × is drawn in CSS so the chip’s text stays its value alone. */}
              <button type="button" aria-label={"Remove " + chip} onClick={() => remove(chip)} />
            </li>
          ))}
        </ul>
      )}
      <span className="visually-hidden" role="status">
        {announcement}
      </span>
    </div>
  );
}
