import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { ResendConfirmationForm } from "@/components/resend-confirmation-form";
import { auth, chosenUsernames } from "@/lib/auth";
import { LINK_PROBLEM_MESSAGES, linkProblemOf } from "@/lib/email-verification";

import { claimChosenUsername } from "./actions";
import { ClaimChosenUsername } from "./claim-chosen-username";

type ConfirmSearchParams = Promise<{ error?: string | string[] }>;

const SUCCESS_BOX =
  "rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900";

// US-45 (ADR 0046): every confirmation link ends here. Better Auth has either
// confirmed the address and signed the person in, or added ?error= to say why not.
async function ConfirmEmailContent({
  searchParams,
}: {
  searchParams: ConfirmSearchParams;
}) {
  const problem = linkProblemOf((await searchParams).error);
  const session = await auth.api.getSession({ headers: await headers() });
  // The username chosen at sign-up, still waiting for this confirmed account.
  const waiting = session?.user.emailVerified
    ? await (await chosenUsernames()).waitingFor(session.user.email)
    : null;
  const claim = waiting && (
    <ClaimChosenUsername username={waiting} action={claimChosenUsername} />
  );

  if (problem === "used") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className={SUCCESS_BOX}>
          {LINK_PROBLEM_MESSAGES.used}
        </p>
        {claim}
        <p className="text-sm">
          {session ? (
            <Link href="/animals" className="underline">
              Continue to the catalog
            </Link>
          ) : (
            <Link href="/login" className="underline">
              Log in
            </Link>
          )}
        </p>
      </div>
    );
  }

  if (problem) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="text-sm text-red-700">
          {LINK_PROBLEM_MESSAGES[problem]}
        </p>
        <ResendConfirmationForm />
      </div>
    );
  }

  // Opened without a link, or the link was opened in another browser.
  if (!session?.user.emailVerified) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-neutral-700">
          Open the link we emailed you to confirm your address. If it is lost or
          has expired, ask for a new one.
        </p>
        <ResendConfirmationForm />
        <p className="text-sm">
          Already confirmed?{" "}
          <Link href="/login" className="underline">
            Log in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className={SUCCESS_BOX}>
        Your email address is confirmed. Welcome to Patas!
      </p>
      {claim}
      <p className="text-sm">
        <Link href="/animals" className="underline">
          Continue to the catalog
        </Link>
      </p>
    </div>
  );
}

export default function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: ConfirmSearchParams;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-2xl font-semibold">Confirm your email address</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <ConfirmEmailContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
