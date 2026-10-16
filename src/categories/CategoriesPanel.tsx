import { DEFAULT_CATEGORIES } from "./defaults";
import s from "../styles/PanelPage.module.css";

export function CategoriesPanel() {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <div>
          <h2>Categories & rules</h2>
          <p>Organize transactions and auto-categorize future imports.</p>
        </div>
      </header>
      <div className={s.main}>
        <section className={`${s.card} ${s.grow}`} aria-label="Rules">
          <h3>Rules</h3>
          <div className={s.empty}>
            <strong>No rules yet</strong>
            <p className={s.muted}>
              Rules match payee or memo text and assign a category automatically.
              Import a statement to start building rules from your own transactions.
            </p>
          </div>
        </section>
      </div>
      <aside className={s.side}>
        <section className={s.card} aria-label="Categories">
          <h3>Categories ({DEFAULT_CATEGORIES.length})</h3>
          <p className={s.muted}>Starter set stored locally. Rename and add coming soon.</p>
          <ul className={s.chips}>
            {DEFAULT_CATEGORIES.map((c) => (
              <li key={c.id} className={s.chip}>{c.name}</li>
            ))}
          </ul>
        </section>
        <section className={`${s.card} ${s.grow}`} aria-label="How rules work">
          <h3>How rules work</h3>
          <ol className={s.steps}>
            <li>Import a bank or card statement.</li>
            <li>Categorize a transaction in the Ledger.</li>
            <li>Save it as a rule to apply to matching rows.</li>
          </ol>
        </section>
      </aside>
    </div>
  );
}
