"use server";

import {
  deleteMatchmakerProfile,
  saveMatchmakerProfile,
} from "@/lib/matchmaker-api";
import {
  isMatchmakerAnswers,
  isMatchmakerProfile,
  PROFILE_WORDING,
  VISITOR_WORDING,
  type DeleteOutcome,
  type SaveOutcome,
} from "@/lib/matchmaker-profile";
import {
  getSavedAnimals,
  getSwipeFeed,
  recordSwipe,
  removeSavedAnimal,
} from "@/lib/matchmaker-swipes-api";
import {
  isSwipeDisposition,
  SWIPE_MESSAGES,
  type SavedAnimalsOutcome,
  type SwipeFeedOutcome,
  type SwipeOutcome,
} from "@/lib/matchmaker-swipes";
import {
  forgetVisitorAnswers,
  keepVisitorAnswers,
} from "@/lib/visitor-answers-api";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A Server Action is a public endpoint, so the answers are checked again here even
// though the form only sends complete ones. The backend checks them a third time.
export async function saveProfileAction(
  profile: unknown,
): Promise<SaveOutcome> {
  if (!isMatchmakerProfile(profile)) {
    return { ok: false, error: PROFILE_WORDING.incomplete };
  }
  return saveMatchmakerProfile(profile);
}

export async function deleteProfileAction(): Promise<DeleteOutcome> {
  return deleteMatchmakerProfile();
}

// A visitor's answers go to their session cookie only; nothing reaches the backend
// (ADR 0034). Checked here for the same reason as above.
export async function saveVisitorAnswersAction(
  answers: unknown,
): Promise<SaveOutcome> {
  if (!isMatchmakerAnswers(answers)) {
    return { ok: false, error: VISITOR_WORDING.incomplete };
  }
  // A visitor is never asked for a district, so none is kept.
  return {
    ok: true,
    answers: { ...(await keepVisitorAnswers(answers)), district: null },
  };
}

// Also called on logout, so the next person on a shared browser does not get them.
export async function clearVisitorAnswersAction(): Promise<DeleteOutcome> {
  await forgetVisitorAnswers();
  return { ok: true };
}

export async function swipeFeedAction(): Promise<SwipeFeedOutcome> {
  return getSwipeFeed();
}

export async function savedAnimalsAction(): Promise<SavedAnimalsOutcome> {
  return getSavedAnimals();
}

export async function recordSwipeAction(
  animalId: unknown,
  disposition: unknown,
): Promise<SwipeOutcome> {
  if (
    typeof animalId !== "string" ||
    !UUID_PATTERN.test(animalId) ||
    !isSwipeDisposition(disposition)
  ) {
    return {
      ok: false,
      problem: "not-found",
      message: SWIPE_MESSAGES["not-found"],
    };
  }
  return recordSwipe(animalId, disposition);
}

export async function removeSavedAnimalAction(
  animalId: unknown,
): Promise<SwipeOutcome> {
  if (typeof animalId !== "string" || !UUID_PATTERN.test(animalId)) {
    return {
      ok: false,
      problem: "not-found",
      message: SWIPE_MESSAGES["not-found"],
    };
  }
  return removeSavedAnimal(animalId);
}
