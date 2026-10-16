import { DEFAULT_CATEGORIES } from "./defaults";
import styles from "./CategoriesPanel.module.css";

export function CategoriesPanel() {
  return (
    <div className={styles.panel}>
      <h2>Categories & rules</h2>
      <p>
        Default categories are seeded into local storage. Create, rename, and
        rule-based auto-categorization come next.
      </p>
      <ul className={styles.list}>
        {DEFAULT_CATEGORIES.map((c) => (
          <li key={c.id} className={styles.chip}>
            {c.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
