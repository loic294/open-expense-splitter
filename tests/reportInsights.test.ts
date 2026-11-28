import assert from "node:assert/strict";
import { test } from "node:test";
import type { GroupMember, Transaction } from "../client/src/types";
import { buildReportInsights, emptyInsightFilters, INSIGHT_DIMENSIONS } from "../client/src/utils/reportInsights";

const members: GroupMember[] = [
  { id: "a", name: "Alex", email: "", picture: null },
  { id: "b", name: "Blair", email: "", picture: null },
];
const expense = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: "one", batchId: "trip", amount: 100, currency: "USD", name: "Dinner",
  description: "", transactionDate: "2026-11-28", paidById: "a", category: "Food",
  tags: '"Paris, Amsterdam", Trip, Trip', splitType: "equal",
  splitData: { includedMemberIds: ["a", "b"], values: {} }, ...overrides,
});

test("all four pies conserve converted expense totals and deduplicate quoted tags", () => {
  const transactions = [
    expense(),
    expense({ id: "two", amount: 50, category: "", tags: "", paidById: "b", currency: "CAD" }),
    expense({ id: "transfer", amount: -20 }),
    expense({ id: "zero", amount: 0 }),
  ];
  const report = buildReportInsights(members, transactions, (t) => t.currency === "CAD" ? t.amount * 2 : t.amount);
  assert.equal(report.total, 200);
  assert.equal(report.count, 2);
  for (const { id } of INSIGHT_DIMENSIONS) {
    assert.equal(report.charts[id].reduce((sum, slice) => sum + slice.amount, 0), 200);
  }
  assert.deepEqual(report.charts.amountPaid.map((slice) => slice.amount), [100, 100]);
  assert.deepEqual(report.charts.tags, [
    { id: "Paris, Amsterdam", label: "Paris, Amsterdam", amount: 50 },
    { id: "Trip", label: "Trip", amount: 50 },
    { id: "", label: "Untagged", amount: 100 },
  ]);
});

test("amount and percentage shares reuse summary weights without premature rounding", () => {
  for (const splitType of ["amount", "percent"] as const) {
    const report = buildReportInsights(members, [expense({
      amount: 99.99, splitType,
      splitData: { includedMemberIds: ["a", "b"], values: { a: 25, b: 75 } },
    })], (t) => t.amount * 2);
    assert.deepEqual(report.charts.amountPaid.map((slice) => slice.amount), [49.995, 149.985]);
    assert.ok(Math.abs(report.charts.amountPaid.reduce((sum, slice) => sum + slice.amount, 0) - 199.98) < 1e-10);
  }
});

test("filters OR within a dimension, AND across dimensions, and keep all options available", () => {
  const transactions = [
    expense(),
    expense({ id: "two", amount: 40, category: "Travel", tags: "", paidById: "b" }),
    expense({ id: "three", amount: 30, category: "Food", tags: "Trip", paidById: "b",
      splitData: { includedMemberIds: ["b"], values: {} } }),
  ];
  const filters = { ...emptyInsightFilters(), paidBy: ["a", "b"], category: ["Food"], amountPaid: ["a"] };
  const report = buildReportInsights(members, transactions, (t) => t.amount, filters);
  assert.equal(report.total, 100);
  assert.equal(report.count, 1);
  assert.equal(report.options.category.length, 2);
  assert.deepEqual(report.charts.amountPaid.map((slice) => slice.amount), [50, 50]);
  const noMatch = buildReportInsights(members, transactions, (t) => t.amount, { ...filters, tags: [""] });
  assert.equal(noMatch.count, 0);
  assert.equal(noMatch.options.tags.length, 3);
  assert.equal(noMatch.charts.paidBy.length, 0);
});

test("missing conversions and empty groups never produce invalid chart values", () => {
  assert.equal(buildReportInsights(members, [expense()], () => NaN).count, 0);
  const report = buildReportInsights([], [], (t) => t.amount);
  assert.equal(report.total, 0);
  for (const { id } of INSIGHT_DIMENSIONS) assert.deepEqual(report.charts[id], []);
});

test("split-share filters omit zero-share members and missing members fall back to the group", () => {
  const transaction = expense({
    splitType: "percent",
    splitData: { includedMemberIds: ["a", "b"], values: { a: 0, b: 100 } },
  });
  const report = buildReportInsights(members, [transaction], (t) => t.amount);
  assert.deepEqual(report.charts.amountPaid, [{ id: "b", label: "Blair", amount: 100 }]);
  assert.equal(buildReportInsights(members, [transaction], (t) => t.amount, {
    ...emptyInsightFilters(), amountPaid: ["a"],
  }).count, 0);
  const fallback = buildReportInsights(members, [expense({
    splitData: { includedMemberIds: ["removed"], values: {} },
  })], (t) => t.amount);
  assert.deepEqual(fallback.charts.amountPaid.map((slice) => slice.amount), [50, 50]);
});
