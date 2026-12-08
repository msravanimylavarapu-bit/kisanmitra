function Icon({ name }) {
  const paths = {
    document: <><path d="M7 3.75h7l4 4v12.5H7z" /><path d="M14 3.75v4h4M10 12h5M10 15.5h5" /></>,
    apply: <><path d="M13 5h6v6M19 5l-9 9" /><path d="M17 13v5H5V6h5" /></>,
    explain: <><path d="M12 3.5l1.8 5.2L19 10.5l-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z" /><path d="M18 15.5l.8 2.2 2.2.8-2.2.8L18 21.5l-.8-2.2-2.2-.8 2.2-.8z" /></>,
    speaker: <><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="M17 9a5 5 0 0 1 0 6M19.5 6.5a9 9 0 0 1 0 11" /></>,
    bookmark: <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" />,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    alert: <><path d="M12 3.5 2.8 20h18.4z" /><path d="M12 9v5M12 17.5v.1" /></>
  };
  return <svg className="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function SchemeCard({
  s, res, lang, t, C, application, onDocs, onApply, onExplain, onSaveScheme, canWrite
}) {
  const documents = s.docs || [];
  const readyCount = documents.filter(key => C && C[`${s.id}${key}`]).length;
  const canSpeak = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
  const readAloud = () => {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(
      `${s.name[lang] || s.name.en}. ${s.desc[lang] || s.desc.en}`
    );
    utterance.lang = { en: "en-IN", te: "te-IN", hi: "hi-IN" }[lang] || "en-IN";
    window.speechSynthesis.speak(utterance);
  };

  return (
    <article className="card scheme-card">
      <div className="scheme-card-meta">
        <span className="tag">{s.level}</span><span className="tag">{t("cat_" + s.cat)}</span>
        {application && <span className="tag">{t(`status${application.status[0].toUpperCase()}${application.status.slice(1)}`)}</span>}
        {res && (
          <span className={"status-badge " + (res.ok ? "status-eligible" : "status-ineligible")}>
            <Icon name={res.ok ? "check" : "alert"} />{res.ok ? t("eligibleBadge") : t("notEligibleBadge")}
          </span>
        )}
      </div>
      <h3>{s.name[lang] || s.name.en}</h3>
      <div className="hint scheme-description">{s.desc[lang] || s.desc.en}</div>
      {res && !res.ok && <div className="no hint scheme-reasons">{t("why")}: {res.why.join("; ")}</div>}
      <div className="scheme-card-foot">
        <span className="hint document-readiness"><Icon name="document" />{readyCount}/{documents.length} {t("docsReady")}</span>
        <span className={"verification " + (s.verified ? "verification-ok" : "verification-warning")}>
          <Icon name={s.verified ? "check" : "alert"} />{s.verified ? t("ver") : t("unver")}
        </span>
      </div>
      <div className="scheme-card-actions">
        <button type="button" className="alt" onClick={() => onDocs(s.id)}><Icon name="document" />{t("docs")}</button>
        <button type="button" onClick={() => onApply(s.id)} disabled={!canWrite}><Icon name="apply" />{t("apply")}</button>
        <button type="button" className="alt" onClick={() => onExplain(s.id)} disabled={!canWrite}><Icon name="explain" />{t("expl")}</button>
        <button type="button" className="alt" onClick={readAloud} disabled={!canSpeak} title={!canSpeak ? t("speechUnavailable") : t("listen")}>
          <Icon name="speaker" />{t("listen")}
        </button>
        <button type="button" className="alt" onClick={() => !application && onSaveScheme(s.id)} disabled={!canWrite || Boolean(application)}>
          <Icon name="bookmark" />{application ? t("schemeSaved") : t("saveScheme")}
        </button>
      </div>
    </article>
  );
}
