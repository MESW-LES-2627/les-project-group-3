import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-page";
import { Loading } from "@/components/ui/loading";
import { ResendConfirmationForm } from "@/components/resend-confirmation-form";
import { Notice } from "@/components/ui/notice";
import { auth, chosenUsernames } from "@/lib/auth";
import { LINK_PROBLEM_MESSAGES, linkProblemOf } from "@/lib/email-verification";

import { claimChosenUsername } from "./actions";
import { ClaimChosenUsername } from "./claim-chosen-username";

type ConfirmSearchParams = Promise<{ error?: string | string[] }>;

// US-45 (ADR 0051): every confirmation link ends here. Better Auth has either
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
        <Notice tone="ok" role="status">
          {LINK_PROBLEM_MESSAGES.used}
        </Notice>
        {claim}
        <p>
          {session ? (
            <Link href="/animals" className="link">
              Continue to the catalog
            </Link>
          ) : (
            <Link href="/login" className="link">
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
        <Notice tone="danger" role="alert">
          {LINK_PROBLEM_MESSAGES[problem]}
        </Notice>
        <ResendConfirmationForm />
      </div>
    );
  }

  // Opened without a link, or the link was opened in another browser.
  if (!session?.user.emailVerified) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted">
          Open the link we emailed you to confirm your address. If it is lost or
          has expired, ask for a new one.
        </p>
        <ResendConfirmationForm />
        <p>
          Already confirmed?{" "}
          <Link href="/login" className="link">
            Log in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Notice tone="ok" role="status">
        Your email address is confirmed. Welcome to Patas!
      </Notice>
      {claim}
      <p>
        <Link href="/animals" className="link">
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
    <AuthPage title="Confirm your email address" species="dog">
      <Suspense fallback={<Loading>Loading…</Loading>}>
        <ConfirmEmailContent searchParams={searchParams} />
      </Suspense>
    </AuthPage>
  );
}
