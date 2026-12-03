import { getAdminMessageAttachment } from "@/lib/reports-api";

export async function GET(request: Request) {
  const attachmentUrl = new URL(request.url).pathname;
  return getAdminMessageAttachment(attachmentUrl);
}
