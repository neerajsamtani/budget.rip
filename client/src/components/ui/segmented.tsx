import { cn } from "@/lib/utils"
import React from "react"

/** A small set of mutually exclusive choices shown side by side, such as Month and Year. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border p-0.5">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={cn("min-h-11 rounded px-3 py-1 text-sm", value === option ? "bg-foreground text-white" : "text-foreground")}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
