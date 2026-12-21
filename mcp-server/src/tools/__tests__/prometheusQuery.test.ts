import { describe, expect, it } from "vitest";
import { limitSeries } from "../prometheusQuery.js";

describe("limitSeries", () => {
  it.each(["scalar", "string"])("preserves %s results", (resultType) => {
    const json = JSON.stringify({ data: { resultType, result: [123, "42"] } });
    expect(limitSeries(json, 1)).toBe(json);
  });
  it.each(["vector", "matrix"])("limits %s series", (resultType) => {
    const json = JSON.stringify({ data: { resultType, result: [{}, {}] } });
    const result = JSON.parse(limitSeries(json, 1));
    expect(result.data.result).toHaveLength(1);
    expect(result.note).toContain("1 of 2 series");
  });
});
