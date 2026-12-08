import { useEffect, useRef, useState } from "react";

export default function GoogleButton({ clientId, onCredential, label, enabled = true }) {
  const ref = useRef(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [ready, setReady] = useState(Boolean(window.google && window.google.accounts));

  useEffect(() => {
    if (ready) return undefined;
    const timer = setInterval(() => {
      if (window.google && window.google.accounts) {
        setReady(true);
        clearInterval(timer);
      }
    }, 300);
    return () => clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!clientId || !enabled || !ready || !ref.current) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: result => callback.current(result.credential)
    });
    window.google.accounts.id.renderButton(ref.current, {
      type: "standard",
      shape: "rectangular",
      size: "large",
      text: "continue_with",
      width: 240
    });
  }, [clientId, enabled, ready]);

  if (!clientId) return null;
  if (!enabled || !ready) {
    return <button type="button" className="alt google-placeholder" disabled>{label || "Google"}</button>;
  }
  return <div ref={ref} className="google-button" aria-label={label || "Continue with Google"} />;
}
