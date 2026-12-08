import { T } from "../i18n.js";

export default function SchemeDetail({ s, lang, t, C, onTick, onBack, onApply, onExplain, canWrite }) {
  return (
    <div className="card">
      <button className="sm alt" onClick={onBack}>←</button>
      <h2>{s.name[lang] || s.name.en}</h2>
      <p>{s.desc[lang] || s.desc.en}</p>
      <h3>{t("docs")}</h3>
      {s.docs.map(d => (
        <label key={d} style={{ display: "block", color: "var(--tx)" }}>
          <input type="checkbox" style={{ width: "auto", margin: "4px 8px 4px 0" }}
            checked={!!C[s.id + d]} disabled={!canWrite} onChange={e => onTick(s.id + d, e.target.checked)} />
          {T[lang].docs_[d]}
        </label>
      ))}
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={() => onApply(s.id)} disabled={!canWrite}>{t("apply")} ↗</button>
        <button className="alt" onClick={() => onExplain(s.id)} disabled={!canWrite}>💡 {t("expl")}</button>
      </div>
    </div>
  );
}
