import { expect, test } from "bun:test";
import fc from "fast-check";
import { layoutDay } from "./layout";

test("separate blocks take the full width", () => {
  const out = layoutDay([
    { id: "a", start: 600, end: 660 },
    { id: "b", start: 660, end: 720 },
  ]);
  expect(out.map((p) => [p.id, p.column, p.columns])).toEqual([
    ["a", 0, 1],
    ["b", 0, 1],
  ]);
});

test("overlapping blocks nest side by side and reuse freed columns", () => {
  const out = layoutDay([
    { id: "a", start: 600, end: 720 },
    { id: "b", start: 630, end: 660 },
    { id: "c", start: 670, end: 700 },
  ]);
  expect(Object.fromEntries(out.map((p) => [p.id, [p.column, p.columns]]))).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2] });
});

test("zero-length blocks keep a minimum length", () => {
  const out = layoutDay([
    { id: "a", start: 600, end: 600 },
    { id: "b", start: 610, end: 620 },
  ]);
  expect(out.every((p) => p.columns === 2)).toBe(true);
});

const spans = fc.uniqueArray(
  fc.record({ id: fc.string({ minLength: 1, maxLength: 4 }), start: fc.integer({ min: 0, max: 1439 }), len: fc.integer({ min: 0, max: 300 }) }),
  { selector: (s) => s.id, maxLength: 25 },
).map((xs) => xs.map(({ id, start, len }) => ({ id, start, end: Math.min(1440, start + len) })));

test("layout invariants: every block placed once, overlaps never share a column, columns fit", () => {
  fc.assert(
    fc.property(spans, fc.integer({ min: 1, max: 60 }), (input, min) => {
      const out = layoutDay(input, min);
      if (out.length !== input.length) return false;
      if (new Set(out.map((p) => p.id)).size !== input.length) return false;
      const stop = (p: { start: number; end: number }) => Math.max(p.end, p.start + min);
      for (const a of out) {
        if (a.column < 0 || a.column >= a.columns) return false;
        for (const b of out) {
          if (a === b) continue;
          const overlap = a.start < stop(b) && b.start < stop(a);
          if (overlap && a.column === b.column) return false;
          if (overlap && a.columns !== b.columns) return false; // one cluster, one width
        }
      }
      return true;
    }),
  );
});

test("layout is independent of input order", () => {
  fc.assert(
    fc.property(spans, (input) => {
      const key = (xs: ReturnType<typeof layoutDay>) => JSON.stringify([...xs].sort((a, b) => (a.id < b.id ? -1 : 1)));
      return key(layoutDay(input)) === key(layoutDay([...input].reverse()));
    }),
  );
});
