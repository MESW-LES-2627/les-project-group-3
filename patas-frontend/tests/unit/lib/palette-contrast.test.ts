import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("../../../src/app/globals.css", import.meta.url),
  "utf8",
);

function token(name: string): string {
  const value = css.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))?.[1];
  if (value === undefined) throw new Error(`No colour token named ${name}`);
  return value;
}

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(token(a)), luminance(token(b))].sort(
    (x, y) => x - y,
  );
  return (light + 0.05) / (dark + 0.05);
}

// The pairs DESIGN.md allows. `surface` is also the white text on petrol.
const TEXT_ON_GROUND = [
  ["ink", ["porcelain", "surface", "mist", "line", "apricot", "apricot-deep", "tongue", "ok-soft", "warn-soft"]],
  ["muted", ["porcelain", "surface", "mist"]],
  ["petrol", ["porcelain", "surface", "mist"]],
  ["surface", ["petrol", "petrol-deep", "ink", "danger", "danger-deep"]],
  ["apricot", ["petrol"]],
  ["ok", ["surface", "mist", "ok-soft"]],
  ["warn", ["surface", "mist", "warn-soft"]],
  ["danger", ["porcelain", "surface", "mist", "danger-soft"]],
  ["danger-deep", ["danger-soft"]],
] as const;

describe("palette", () => {
  it.each(
    TEXT_ON_GROUND.flatMap(([text, grounds]) =>
      grounds.map((ground) => [text, ground] as const),
    ),
  )("keeps %s text readable on %s", (text, ground) => {
    expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["surface", "porcelain", "mist"])(
    "keeps the edge of a field visible on %s",
    (ground) => {
      expect(contrast("field", ground)).toBeGreaterThanOrEqual(3);
    },
  );
});
