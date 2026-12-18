import { expect, it } from "vitest";
import { groupMarkers, withinRadius } from "@/lib/branch-map";

it("keeps overlapping banks accessible and separates them on zoom", () => {
  const banks = [0, 12, 50];
  expect(groupMarkers(banks, x => ({ x, y: 0 }))).toEqual([[0, 12], [50]]);
  expect(groupMarkers(banks, x => ({ x: x * 4, y: 0 }))).toEqual([[0], [12], [50]]);
});

it("retains every bank sharing the same coordinates", () => {
  const banks = ["Bank A", "Bank B", "Partner"];
  expect(groupMarkers(banks, () => ({ x: 1, y: 2 }))).toEqual([banks]);
});

it("keeps the boundary but excludes distant alternatives without rounding", () => {
  const banks = [5000, 5001, 90000].map(distanceMetres => ({ distanceMetres }));
  expect(withinRadius(banks, 5)).toEqual([banks[0]]);
  expect(withinRadius(banks, 1)).toEqual([]);
  expect(banks).toHaveLength(3);
});
