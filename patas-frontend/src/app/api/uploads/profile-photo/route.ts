import { NextResponse } from "next/server";

import { backendUrl } from "@/lib/backend";
import { bearerToken } from "@/lib/matchmaker-api";

export async function POST(request: Request) {
  const token = await bearerToken();
  const body = await request.json().catch(() => ({}));

  const response = await fetch(`${backendUrl()}/me/photo/presigned-url`, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const detail =
      errorBody && typeof errorBody.detail === "string"
        ? errorBody.detail
        : "Unable to prepare photo upload";
    return NextResponse.json({ error: detail }, { status: response.status });
  }

  return NextResponse.json(await response.json());
}
