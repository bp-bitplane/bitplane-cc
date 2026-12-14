import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "./select";

const meta: Meta = { title: "Primitives/Form controls" };
export default meta;

const label = "flex items-center gap-1.5";

export const Inputs: StoryObj = {
  render: () => (
    <div className="flex w-72 flex-col gap-2">
      <Input aria-label="Plane name" placeholder="Plane name" />
      <Input aria-label="Branch" defaultValue="alfonz/bitplane-cc-refactor" className="font-mono" />
      <Input aria-label="Invalid" defaultValue="bad name!" aria-invalid />
      <Input aria-label="Disabled" defaultValue="Disabled" disabled />
    </div>
  ),
};

export const Checkboxes: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-2">
      <label className={label}>
        <Checkbox /> Capture the login-shell environment
      </label>
      <label className={label}>
        <Checkbox defaultChecked /> Don't fetch
      </label>
      <label className={`${label} text-faint-foreground`}>
        <Checkbox disabled /> Disabled
      </label>
    </div>
  ),
};

export const Radios: StoryObj = {
  render: () => (
    <RadioGroup defaultValue="new" aria-label="Branch">
      <label className={label}>
        <RadioGroupItem value="new" /> New branch
      </label>
      <label className={label}>
        <RadioGroupItem value="existing" /> Existing branch
      </label>
      <label className={`${label} text-faint-foreground`}>
        <RadioGroupItem value="any" disabled /> Any
      </label>
    </RadioGroup>
  ),
};

export const Selects: StoryObj = {
  render: () => (
    <div className="flex w-72 flex-col gap-2">
      <Select<string> defaultValue="mac" items={HOST_ITEMS}>
        <SelectTrigger aria-label="Host">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {HOST_ITEMS.map((h) => (
            <SelectItem key={h.value} value={h.value} disabled={h.value === "gpu-1"}>
              <SelectItemText>{h.label}</SelectItemText>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select<string> items={HOST_ITEMS}>
        <SelectTrigger aria-label="Unpicked host" aria-invalid>
          <SelectValue placeholder="Pick a host…" />
        </SelectTrigger>
        <SelectContent>
          {HOST_ITEMS.map((h) => (
            <SelectItem key={h.value} value={h.value}>
              <SelectItemText>{h.label}</SelectItemText>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ),
};

export const SelectOpen: StoryObj = {
  render: () => (
    <div className="h-40 w-72">
      <Select<string> defaultValue="build" items={HOST_ITEMS} defaultOpen>
        <SelectTrigger aria-label="Host">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {HOST_ITEMS.map((h) => (
            <SelectItem key={h.value} value={h.value} disabled={h.value === "gpu-1"}>
              <SelectItemText>{h.label}</SelectItemText>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ),
};

const HOST_ITEMS = [
  { value: "mac", label: "This Mac · via This Mac" },
  { value: "build", label: "build · via build" },
  { value: "gpu-1", label: "gpu-1 · via build (error)" },
];
