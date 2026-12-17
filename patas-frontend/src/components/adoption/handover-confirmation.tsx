import { ConfirmHandoverButton } from "@/components/adoption/confirm-handover-button";
import type { ConfirmHandoverAction } from "@/lib/adoption";
import { handoverStep, type ConversationRequest } from "@/lib/conversation";

type HandoverConfirmationProps = {
  conversation: ConversationRequest;
  action: ConfirmHandoverAction;
};

// US-18, US-41: the caller's step in the handover of an accepted request, the same on
// the Requests lists and on the request page: confirm it, or wait for the other side.
export function HandoverConfirmation({
  conversation,
  action,
}: HandoverConfirmationProps) {
  const step = handoverStep(conversation);
  if (step.kind === "waiting") {
    return (
      <p className="text-sm font-medium text-forest">
        You confirmed the handover. Waiting for the {step.waitingFor} to confirm.
      </p>
    );
  }
  if (step.kind === "confirm") {
    const { request } = conversation;
    return (
      <ConfirmHandoverButton
        applicationId={request.id}
        animalId={request.animal_id}
        animalName={request.animal_name}
        otherSideConfirmed={step.otherSideConfirmed}
        action={action}
      />
    );
  }
  return null;
}
