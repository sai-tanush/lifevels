import { z } from "zod";
import { formatINR, paiseToRupees } from "@/lib/money";
import { listAccounts, getAccountBalances } from "@/server/services/accounts";
import {
  createTransaction,
  deleteTransaction,
  getMonthSummary,
  listCategories,
} from "@/server/services/finance";
import { ToolError } from "../errors";
import { resolveAgentDate } from "../dates";
import { rupeesToPaiseAmount, rupeeAmountSchema } from "../money";
import { resolveNamed } from "../names";
import { defineTool } from "../registry";

const dateInput = z.string().trim().max(20);

const moneyInputSchema = z.object({
  amount: rupeeAmountSchema,
  account: z
    .string()
    .trim()
    .min(1, "Name the account. If several accounts exist, ask the user which one.")
    .max(80),
  category: z
    .string()
    .trim()
    .min(1, "Name the category. If it is unclear, ask the user which one.")
    .max(80),
  date: dateInput.nullish(),
  note: z.string().trim().max(200).nullish(),
});

type MoneyInput = z.infer<typeof moneyInputSchema>;

export const listAccountsTool = defineTool<Record<string, never>>({
  name: "list_accounts",
  description: "List finance accounts with balances.",
  scope: "money:read",
  risk: "read",
  input: z.object({}).strict(),
  async run(_input, context) {
    const balances = await getAccountBalances({ asOf: context.today });
    return {
      result: {
        accounts: balances.map((row) => ({
          id: row.account.id,
          name: row.account.name,
          type: row.account.type,
          institution: row.account.institution,
          balancePaise: row.balancePaise,
          balanceRupees: paiseToRupees(row.balancePaise),
          minePaise: row.minePaise,
          mineRupees: paiseToRupees(row.minePaise),
        })),
      },
    };
  },
});

export const listCategoriesTool = defineTool<{ type?: "income" | "expense" }>({
  name: "list_categories",
  description: "List income and expense categories.",
  scope: "money:read",
  risk: "read",
  input: z.object({ type: z.enum(["income", "expense"]).optional() }),
  async run(input) {
    const rows = await listCategories(input.type);
    return {
      result: {
        categories: rows.map((row) => ({
          id: row.id,
          name: row.name,
          type: row.type,
          active: row.active,
        })),
      },
    };
  },
});

async function resolveMoneyRefs(input: MoneyInput, type: "income" | "expense") {
  const [accounts, categories] = await Promise.all([listAccounts(), listCategories(type)]);
  const account = resolveNamed(accounts, input.account, {
    field: "account",
    getName: (row) => row.name,
    getId: (row) => row.id,
    getLabel: (row) => `${row.name} (${row.type.replace("_", " ")})`,
  });
  const category = resolveNamed(categories, input.category, {
    field: "category",
    getName: (row) => row.name,
    getId: (row) => row.id,
    getLabel: (row) => `${row.name} (${row.type})`,
  });
  return { account, category };
}

function makeMoneyTool(type: "income" | "expense", name: "add_expense" | "add_income") {
  const label = type === "expense" ? "expense" : "income";
  const title = type === "expense" ? "Add expense" : "Add income";
  return defineTool<MoneyInput>({
    name,
    description:
      type === "expense"
        ? "Propose an expense in rupees: amount, account, category, date, note. Always asks approval."
        : "Propose income in rupees: amount, account, category, date, note. Always asks approval.",
    scope: "money:write",
    risk: "money",
    input: moneyInputSchema,
    async preview(input, context) {
      const { account, category } = await resolveMoneyRefs(input, type);
      const date = input.date ? resolveAgentDate(input.date, context, "date") : context.today;
      const paise = rupeesToPaiseAmount(input.amount);
      const assumedCategory = context.assumptions?.includes("category") ?? false;
      return {
        title: `${title}: ${formatINR(paise, { decimals: true })}`,
        lines: [
          `Amount: ${formatINR(paise, { decimals: true })}`,
          `Type: ${label}`,
          `Account: ${account.name}`,
          `Category: ${category.name}${assumedCategory ? " (assumed)" : ""}`,
          `Date: ${date}`,
          ...(input.note ? [`Note: ${input.note}`] : []),
        ],
        risk: "money",
        ...(assumedCategory ? { assumed: ["category"] } : {}),
      };
    },
    async run(input, context) {
      const { account, category } = await resolveMoneyRefs(input, type);
      const date = input.date ? resolveAgentDate(input.date, context, "date") : context.today;
      const amountPaise = rupeesToPaiseAmount(input.amount);
      const note = input.note?.trim() || null;
      const row = await createTransaction({
        date,
        amountPaise,
        type,
        categoryId: category.id,
        account: account.name,
        accountId: account.id,
        pocketId: null,
        note,
      });
      return {
        result: {
          id: row.id,
          type: row.type,
          date: row.date,
          amountPaise: row.amountPaise,
          amountRupees: paiseToRupees(row.amountPaise),
          account: account.name,
          accountId: account.id,
          category: category.name,
          categoryId: category.id,
          note,
        },
        undo: { transactionId: row.id },
      };
    },
    async undo(undoData) {
      const { transactionId } = undoData as { transactionId: string };
      const deleted = await deleteTransaction(transactionId);
      if (!deleted) throw new ToolError("That transaction no longer exists.");
    },
  });
}

export const addExpenseTool = makeMoneyTool("expense", "add_expense");
export const addIncomeTool = makeMoneyTool("income", "add_income");

export const getMonthSummaryTool = defineTool<{ month?: string }>({
  name: "get_month_summary",
  description: "Income, expense, net and savings for a month.",
  scope: "money:read",
  risk: "read",
  input: z.object({
    month: z
      .string()
      .trim()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2027-01.")
      .optional(),
  }),
  async run(input, context) {
    const month = input.month ?? context.today.slice(0, 7);
    const summary = await getMonthSummary(month);
    return {
      result: {
        month,
        incomePaise: summary.income,
        expensePaise: summary.expense,
        netPaise: summary.net,
        incomeRupees: paiseToRupees(summary.income),
        expenseRupees: paiseToRupees(summary.expense),
        netRupees: paiseToRupees(summary.net),
        txCount: summary.txCount,
        savingsRate: summary.savingsRate,
        currency: "INR",
      },
    };
  },
});
