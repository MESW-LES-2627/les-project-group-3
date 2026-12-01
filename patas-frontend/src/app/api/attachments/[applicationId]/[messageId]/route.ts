import { getFile } from "@/lib/conversation-api";

// US-22: the one address a browser opens a chat file from (an <img src>, a PDF
// link). It asks the backend as the signed-in person, so only the two sides of the
// request get the file, and the storage key never reaches the browser.
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/attachments/[applicationId]/[messageId]">,
) {
  const { applicationId, messageId } = await ctx.params;
  const answer = await getFile(applicationId, messageId);
  if (!answer.ok) {
    // 404 (not yours, or not there), 410 (the request ended), anything else 503.
    const status =
      answer.status === 404 || answer.status === 410 ? answer.status : 503;
    return new Response(null, { status });
  }
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const name of ["Content-Type", "Content-Disposition", "Content-Length"]) {
    const value = answer.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }
  return new Response(answer.body, { status: 200, headers });
}
