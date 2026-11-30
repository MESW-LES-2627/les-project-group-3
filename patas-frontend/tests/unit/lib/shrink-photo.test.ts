import { describe, expect, it } from "vitest";

import { PHOTO_MAX_SIDE, fitWithin } from "@/lib/shrink-photo";

// US-22: a phone photo is shrunk in the browser so it fits what one request may
// carry; the backend redraws it again anyway.
describe("fitWithin", () => {
  it("shrinks a big landscape photo to 2048 on its longest side", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: PHOTO_MAX_SIDE, height: 1536 });
  });

  it("shrinks a portrait photo by its height", () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 1536, height: PHOTO_MAX_SIDE });
  });

  it("never enlarges a small photo", () => {
    expect(fitWithin(1000, 500)).toEqual({ width: 1000, height: 500 });
  });

  it("keeps a photo of exactly 2048 as it is", () => {
    expect(fitWithin(2048, 100)).toEqual({ width: 2048, height: 100 });
  });
});
