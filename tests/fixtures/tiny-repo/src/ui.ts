import { reportExpense, saveExpense } from "./store";

export function submitExpense(id: string, amount: number): string {
  const saved = saveExpense(id, amount);
  return reportExpense(saved);
}

export function unrelated(): void {}
