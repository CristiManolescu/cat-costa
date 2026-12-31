import { expect, test } from "vitest";
import { de } from "../src/words";

test("a number and its noun", () => {
  const said = [2, 19, 20, 50, 100, 101, 119, 120].map(n => `${n}${de(n)} runde`);
  expect(said).toEqual(["2 runde", "19 runde", "20 de runde", "50 de runde", "100 de runde", "101 runde", "119 runde", "120 de runde"]);
});
