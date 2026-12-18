import Link from "next/link";

import type { ClaimResult } from "@/lib/chosen-username";

// What became of the username chosen at sign-up (US-45).
export function ChosenUsernameNotice({ result }: { readonly result: ClaimResult }) {
  if (result.status === "claimed") {
    return <p className="text-sm">Your username is @{result.username}.</p>;
  }
  if (result.status === "failed") {
    return (
      <p role="alert" className="text-sm text-red-700">
        We could not give you the username @{result.username}: {result.error}{" "}
        <Link href="/profile" className="underline">
          Choose another one on your profile.
        </Link>
      </p>
    );
  }
  return null;
}
