// US-45 (ADR 0051): an account gets a session only once its email address is
// confirmed. The scripts confirm their own users the way the emailed link does: they
// sign the same token with the app's secret and open /api/auth/verify-email, which
// confirms the address and answers with a session cookie.
import { createEmailVerificationToken } from "better-auth/api";

// Docker Compose's development default. Set BETTER_AUTH_SECRET when the app runs
// with another secret.
const DEV_SECRET = "dev-insecure-betterauth-secret-change-in-prod";

export function cookieOf(response) {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

export async function confirmAndSignIn(next, email) {
  const secret = process.env.BETTER_AUTH_SECRET ?? DEV_SECRET;
  const token = await createEmailVerificationToken(secret, email);
  const query = new URLSearchParams({ token, callbackURL: "/confirm-email" });
  const response = await fetch(`${next}/api/auth/verify-email?${query}`, {
    redirect: "manual",
  });
  const location = response.headers.get("location") ?? "";
  const cookie = cookieOf(response);
  if (location.includes("error=") || !cookie.includes("session_token")) {
    throw new Error(
      `could not confirm ${email} (HTTP ${response.status}, ${location || "no redirect"}). ` +
        "Is BETTER_AUTH_SECRET the app's secret?",
    );
  }
  return cookie;
}
