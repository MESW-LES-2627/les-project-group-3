// US-22: shrinking a photo in the browser before it is sent.
export const PHOTO_MAX_SIDE = 2048;
const PHOTO_QUALITY = 0.85;

// The size a photo is drawn at: at most PHOTO_MAX_SIDE on its longest side, never
// larger than it was.
export function fitWithin(
  width: number,
  height: number,
  max = PHOTO_MAX_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// Only so a phone photo fits what one request may carry through Vercel. The backend
// redraws it again and removes its location: this is not the privacy step.
export async function shrinkPhoto(file: File): Promise<File> {
  // "from-image": a portrait phone photo is drawn upright.
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }
    // A transparent PNG becomes white, like the backend does.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY),
    );
    if (!blob) {
      return file;
    }
    return new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, {
      type: "image/jpeg",
    });
  } finally {
    bitmap.close();
  }
}
