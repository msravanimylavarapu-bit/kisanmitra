import { useEffect, useRef, useState } from "react";

const speechLanguages = { en: "en-IN", te: "te-IN", hi: "hi-IN" };

export default function Chat({ t, msgs, onAsk, busy, lang, canWrite }) {
  const [v, setV] = useState("");
  const [listening, setListening] = useState(false);
  const [speechMessage, setSpeechMessage] = useState("");
  const box = useRef(null);
  const recognition = useRef(null);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs]);
  useEffect(() => () => recognition.current?.abort(), []);

  const toggleListening = () => {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    if (!SpeechRecognition) {
      setSpeechMessage(t("speechUnavailable"));
      return;
    }
    setSpeechMessage("");
    const nextRecognition = new SpeechRecognition();
    recognition.current = nextRecognition;
    nextRecognition.lang = speechLanguages[lang] || speechLanguages.en;
    nextRecognition.interimResults = false;
    nextRecognition.maxAlternatives = 1;
    nextRecognition.onresult = event => {
      const transcript = event.results[0][0].transcript.trim();
      if (transcript) setV(current => [current, transcript].filter(Boolean).join(" "));
    };
    nextRecognition.onerror = () => {
      setSpeechMessage(t("speechError"));
      setListening(false);
    };
    nextRecognition.onend = () => setListening(false);
    try {
      nextRecognition.start();
      setListening(true);
    } catch (error) {
      setListening(false);
      setSpeechMessage(t("speechError"));
    }
  };

  const send = event => {
    event.preventDefault();
    const text = v.trim();
    if (text && !busy && canWrite) {
      setV("");
      onAsk(text);
    }
  };
  const starters = [t("starterLand"), t("starterKcc"), t("starterLoan")];

  return (
    <section className="chat-layout" aria-label="BhoomiBot">
      <div className="chat-messages" ref={box} role="log" aria-live="polite">
        {!msgs.length ? (
          <div className="chat-welcome">
            <p className="hint">{t("askhint")}</p>
            <div className="starter-chips" aria-label={t("starterQuestions")}>
              {starters.map(question => (
                <button key={question} type="button" className="alt" disabled={busy || !canWrite}
                  onClick={() => onAsk(question)}>{question}</button>
              ))}
            </div>
          </div>
        ) : msgs.map((message, index) => {
          const typing = busy && index === msgs.length - 1 && message.r !== "user";
          return (
            <div key={index} className={"chat-message-row " + (message.r === "user" ? "chat-user-row" : "chat-ai-row")}>
              <div className={"chat-bubble " + (message.r === "user" ? "chat-user-bubble" : "chat-ai-bubble")}>
                {typing ? (
                  <span className="typing-indicator" role="status" aria-label={t("typing")}>
                    <span /><span /><span />
                  </span>
                ) : String(message.c || "").replace(/\*\*/g, "")}
              </div>
            </div>
          );
        })}
      </div>
      <form className="chat-composer" onSubmit={send}>
        <input aria-label={t("ask")} placeholder={t("ask")} value={v} disabled={busy || !canWrite}
          onChange={event => setV(event.target.value)} />
        <button type="button" className={"chat-mic " + (listening ? "danger" : "alt")} aria-label={listening ? t("stopMic") : t("mic")}
          title={listening ? t("stopMic") : t("mic")} aria-pressed={listening} disabled={busy || !canWrite || !SpeechRecognition}
          onClick={toggleListening}>
          <svg className="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
          </svg>
        </button>
        <button type="submit" className="chat-send" aria-label={t("send")} disabled={busy || !canWrite || !v.trim()}>➤</button>
      </form>
      {speechMessage && <p className="hint chat-note" role="status">{speechMessage}</p>}
      {!SpeechRecognition && <p className="hint chat-note">{t("speechUnavailable")}</p>}
      {!canWrite && <p className="hint chat-note">{t("offlineReadOnly")}</p>}
      <p className="hint chat-note">{t("note")}</p>
    </section>
  );
}
