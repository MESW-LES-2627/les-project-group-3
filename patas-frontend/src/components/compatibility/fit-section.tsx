import { headers } from "next/headers";
import Link from "next/link";

import { fitAction, visitorFitAction } from "@/app/animals/[id]/actions";
import { auth } from "@/lib/auth";
import { readVisitorAnswers } from "@/lib/visitor-answers-api";

import { FitCard } from "./fit-card";

type FitSectionProps = {
  animalId: string;
  animalName: string;
  ownerId: string;
};

// The last band of the animal card. Decides who gets the fit: the page stays public,
// so a visitor with quiz answers in this browser session gets the same card, scored
// from those answers (ADR 0034); a visitor without them is invited to take the quiz.
// The owner sees nothing (not even the divider), since their own animal has no fit.
export async function FitSection({
  animalId,
  animalName,
  ownerId,
}: FitSectionProps) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (session?.user.id === ownerId) {
    return null;
  }
  if (session) {
    return (
      <div className="mt-6 border-t border-line pt-5">
        <FitCard
          animalId={animalId}
          animalName={animalName}
          action={fitAction}
        />
      </div>
    );
  }
  const answers = await readVisitorAnswers();
  return (
    <div className="mt-6 border-t border-line pt-5">
      {answers ? (
        <FitCard
          animalId={animalId}
          animalName={animalName}
          action={visitorFitAction}
        />
      ) : (
        <p className="text-sm text-muted">
          <Link
            href="/matchmaker"
            className="font-semibold text-forest underline"
          >
            Answer the Matchmaker quiz
          </Link>{" "}
          to see how well {animalName} fits your home. No account needed.{" "}
          <Link href="/login" className="font-semibold text-forest underline">
            Log in
          </Link>{" "}
          if you already have one.
        </p>
      )}
    </div>
  );
}
