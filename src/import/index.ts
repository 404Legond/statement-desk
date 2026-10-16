/** Import pipeline stub — all stages must remain local. */
export type ImportStage =
  | "reading"
  | "pages"
  | "text"
  | "transactions"
  | "totals"
  | "review";
