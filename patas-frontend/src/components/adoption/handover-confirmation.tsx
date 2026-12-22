import { ConfirmHandoverButton } from "@/components/adoption/confirm-handover-button";
import { NamePlate } from "@/components/ui/name-plate";
import type { ConfirmHandoverAction } from "@/lib/adoption";
import { handoverStep, type ConversationRequest } from "@/lib/conversation";

type HandoverConfirmationProps = {
  conversation: ConversationRequest;
  action: ConfirmHandoverAction;
};

// US-18, US-41: the caller's step in the handover of an accepted request, the same on
// the Requests lists and on the request page: confirm it, or wait for the other side.
// The animal's plate shows the same thing: each confirmation puts in one screw. The
// tree stays the same from step to step, so the plate is seen moving when it changes.
export function HandoverConfirmation({
  conversation,
  action,
}: HandoverConfirmationProps) {
  const { request } = conversation;
  const step = handoverStep(conversation);
  const done = request.status === "adopted";
  if (step.kind !== "waiting" && step.kind !== "confirm" && !done) {
    return null;
  }

  return (
    <div className="flex w-full flex-col items-center gap-x-10 gap-y-7 rounded-2xl bg-sky px-5 py-7 sm:flex-row sm:px-8">
      <NamePlate
        screws={{
          left: done || request.owner_confirmed_at !== null,
          right: done || request.applicant_confirmed_at !== null,
        }}
        className="text-5xl sm:max-w-[50%]"
      >
        {request.animal_name}
      </NamePlate>
      <div className="min-w-0 flex-1 max-sm:text-center">
        {done ? (
          <p className="text-lg font-bold">
            Both sides confirmed the handover. {request.animal_name} is home.
          </p>
        ) : step.kind === "waiting" ? (
          <p className="text-lg font-bold">
            You confirmed the handover. Waiting for the {step.waitingFor} to
            confirm.
          </p>
        ) : step.kind === "confirm" ? (
          <ConfirmHandoverButton
            applicationId={request.id}
            animalId={request.animal_id}
            animalName={request.animal_name}
            otherSideConfirmed={step.otherSideConfirmed}
            action={action}
          />
        ) : null}
      </div>
    </div>
  );
}
