import { useId, useState } from "react";

const eyeProps = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" };
const Eye = () => (<svg {...eyeProps}><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" /></svg>);
const EyeOff = () => (<svg {...eyeProps}><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" /><path d="M3 3l18 18" /></svg>);

export function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  inputMode,
  autoComplete,
  required = false,
  disabled = false,
  minLength,
  maxLength,
  min,
  max,
  step
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  const isPw = type === "password";
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input
          id={id}
          type={isPw && show ? "text" : type}
          value={value ?? ""}
          placeholder={placeholder}
          inputMode={inputMode}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          minLength={minLength}
          maxLength={maxLength}
          min={min}
          max={max}
          step={step}
          onChange={e => onChange(e.target.value)}
        />
        {isPw && (
          <button type="button" className="alt mic" aria-label="Show or hide password" onClick={() => setShow(s => !s)}>
            {show ? <Eye /> : <EyeOff />}
          </button>
        )}
      </div>
    </>
  );
}

export function Select({ label, value, onChange, options }) {
  return (
    <>
      <label>{label}</label>
      <select value={value ?? options[0][0]} onChange={e => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </>
  );
}
