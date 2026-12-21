"use client";
import { useId, useState, useRef, type ComponentProps } from "react";
import {
  formatPostal,
  postalHint,
  postalText,
  recentPostal,
  rememberPostal,
} from "@/lib/postal-memory";

type Props = Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur"> & {
  country: string;
  scope: string;
  value: string;
  change: (value: string) => void;
  commit?: (value: string) => void;
};

export function PostalInput({
  country,
  scope,
  value,
  change,
  commit,
  ...props
}: Props) {
  const id = useId();
  const dirty = useRef(false);
  const [options, setOptions] = useState<{
    country: string;
    scope: string;
    codes: string[];
  }>();
  const codes =
    options?.country === country && options.scope === scope
      ? options.codes
      : [];
  return (
    <>
      <input
        type="text"
        inputMode="text"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        pattern={
          country === "CA"
            ? "[A-Za-z][0-9][A-Za-z](?: |-)?[0-9][A-Za-z][0-9]"
            : undefined
        }
        title={
          country === "CA"
            ? "Use a Canadian postal code like K1A 0B1"
            : undefined
        }
        autoComplete="postal-code"
        maxLength={20}
        placeholder={postalHint(country)}
        {...props}
        list={id}
        value={value}
        onFocus={() =>
          setOptions({ country, scope, codes: recentPostal(scope, country) })
        }
        onChange={(e) => {
          dirty.current = true;
          change(postalText(e.target.value));
        }}
        onBlur={(e) => {
          const v = formatPostal(country, e.target.value);
          if (v !== value) change(v);
          if (dirty.current) rememberPostal(scope, country, v);
          dirty.current = false;
          if (e.currentTarget.validity.valid) commit?.(v);
        }}
      />
      <datalist id={id}>
        {codes.map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>
    </>
  );
}
