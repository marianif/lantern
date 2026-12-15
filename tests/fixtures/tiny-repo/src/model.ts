export interface Expense {
  id: string;
  amount: number;
}

export function createExpense(id: string, amount: number): Expense {
  return { id, amount };
}
