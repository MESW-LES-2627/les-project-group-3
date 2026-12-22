import Link from "next/link";

import { Notice } from "@/components/ui/notice";
import type { ClaimResult } from "@/lib/chosen-username";

// What became of the username chosen at sign-up (US-45).
export function ChosenUsernameNotice({ result }: { readonly result: ClaimResult }) {
  if (result.status === "claimed") {
    return <p>Your username is @{result.username}.</p>;
  }
  if (result.status === "failed") {
    return (
      <Notice tone="danger" role="alert">
        We could not give you the username @{result.username}: {result.error}{" "}
        <Link href="/profile" className="link">
          Choose another one on your profile.
        </Link>
      </Notice>
    );
  }
  return null;
}
