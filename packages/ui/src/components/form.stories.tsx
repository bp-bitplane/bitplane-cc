import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { NativeSelect } from "./native-select";
import { RadioGroup, RadioGroupItem } from "./radio-group";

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

export const NativeSelects: StoryObj = {
  render: () => (
    <div className="flex w-72 flex-col gap-2">
      <NativeSelect aria-label="Host" defaultValue="mac">
        <option value="mac">This Mac · via This Mac</option>
        <option value="build">build · via build</option>
        <option value="gpu-1" disabled>
          gpu-1 · via build (error)
        </option>
      </NativeSelect>
      <NativeSelect aria-label="Unpicked host" defaultValue="" aria-invalid>
        <option value="">Pick a host…</option>
      </NativeSelect>
    </div>
  ),
};
