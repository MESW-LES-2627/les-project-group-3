import { afterEach, describe, expect, it, vi } from "vitest";

import { PHOTO_MAX_SIDE, fitWithin, shrinkPhoto } from "@/lib/shrink-photo";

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

// shrinkPhoto runs in the browser; here the browser's image APIs are stood in for,
// and what is checked is what it asks of them and what it gives back.
describe("shrinkPhoto", () => {
  type Drawn = { calls: string[]; size: { width: number; height: number } };

  function fakeBrowser(options: {
    width: number;
    height: number;
    blob?: Blob | null;
    noContext?: boolean;
  }) {
    const drawn: Drawn = { calls: [], size: { width: 0, height: 0 } };
    const bitmap = {
      width: options.width,
      height: options.height,
      close: vi.fn(),
    };
    const createImageBitmap = vi.fn(async () => bitmap);
    const canvas = {
      width: 0,
      height: 0,
      getContext: () =>
        options.noContext
          ? null
          : {
              set fillStyle(value: string) {
                drawn.calls.push(`fill ${value}`);
              },
              fillRect: () => drawn.calls.push("fillRect"),
              drawImage: (_image: unknown, _x: number, _y: number, w: number, h: number) => {
                drawn.calls.push("drawImage");
                drawn.size = { width: w, height: h };
              },
            },
      toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
        drawn.calls.push(`toBlob ${type} ${quality}`);
        done(
          options.blob === undefined
            ? new Blob(["jpeg"], { type: "image/jpeg" })
            : options.blob,
        );
      },
    };
    vi.stubGlobal("createImageBitmap", createImageBitmap);
    vi.stubGlobal("document", { createElement: () => canvas });
    return { drawn, bitmap, canvas, createImageBitmap };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const phonePhoto = new File([new Uint8Array(10)], "IMG_2041.png", {
    type: "image/png",
  });

  it("draws a big photo at 2048, upright, on white, as a JPEG", async () => {
    const { drawn, bitmap, canvas, createImageBitmap } = fakeBrowser({
      width: 4000,
      height: 3000,
    });

    const shrunk = await shrinkPhoto(phonePhoto);

    // Upright: the browser applies the EXIF orientation while decoding.
    expect(createImageBitmap).toHaveBeenCalledWith(phonePhoto, {
      imageOrientation: "from-image",
    });
    expect([canvas.width, canvas.height]).toEqual([PHOTO_MAX_SIDE, 1536]);
    expect(drawn.size).toEqual({ width: PHOTO_MAX_SIDE, height: 1536 });
    // White first, so a transparent PNG does not turn black.
    expect(drawn.calls).toEqual([
      "fill #ffffff",
      "fillRect",
      "drawImage",
      "toBlob image/jpeg 0.85",
    ]);
    expect(shrunk.type).toBe("image/jpeg");
    expect(shrunk.name).toBe("IMG_2041.jpg");
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("sends the photo as it was when the browser cannot draw it", async () => {
    const { bitmap } = fakeBrowser({ width: 100, height: 100, noContext: true });
    expect(await shrinkPhoto(phonePhoto)).toBe(phonePhoto);
    expect(bitmap.close).toHaveBeenCalled();

    fakeBrowser({ width: 100, height: 100, blob: null });
    expect(await shrinkPhoto(phonePhoto)).toBe(phonePhoto);
  });

  it("lets a file the browser cannot read as a photo fail", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new DOMException("not an image", "InvalidStateError");
      }),
    );

    await expect(shrinkPhoto(phonePhoto)).rejects.toThrow("not an image");
  });
});
