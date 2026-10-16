export type TransactionType = "income" | "expenditure";

export type Transaction = {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  description: string;
  amount: number; // always positive; type determines column
  type: TransactionType;
  category: string;
  account?: string;
  needsReview: boolean;
  sourceStatementId?: string;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: string;
  name: string;
  kind: TransactionType | "either";
};

export type CategorizationRule = {
  id: string;
  match: string; // substring match on description (case-insensitive)
  categoryId: string;
};

export type AppMeta = {
  schemaVersion: number;
  lastSavedAt: string | null;
};
