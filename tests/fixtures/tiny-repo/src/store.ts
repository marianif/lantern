import { createExpense, type Expense } from "./model";

export function saveExpense(id: string, amount: number): Expense {
  const expense = createExpense(id, amount);
  return expense;
}

export function updateExpense(expense: Expense): Expense {
  return expense;
}

export function reportExpense(expense: Expense): string {
  return `${expense.id}:${expense.amount}`;
}
