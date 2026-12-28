import { useEffect, useRef, useState } from "react";

// What a field shows: the text typed into it while it has focus, else `value`. The draft comes
// back through the atoms after each keystroke, so a field showing it would drop the keys typed
// in between.
export function useFieldText(value: string) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  useEffect(() => {
    if (document.activeElement !== ref.current) setText(value);
  }, [value]);
  return { ref, text, setText, reset: () => setText(value) };
}
