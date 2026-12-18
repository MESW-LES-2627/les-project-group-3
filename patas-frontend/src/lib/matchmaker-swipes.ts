import { REASON_KINDS, type Reason, type ReasonKind } from "@/lib/compatibility";

export const SWIPE_DISPOSITIONS = ["passed", "saved"] as const;
export type SwipeDisposition = (typeof SWIPE_DISPOSITIONS)[number];

export type SwipeFit = {
  score: number;
  is_compatible: boolean;
  reasons: Reason[];
};

export type SwipeAnimal = {
  id: string;
  owner_id: string;
  owner_name: string;
  owner_username: string;
  name: string;
  species: string;
  // The first photo, or null when the animal has none.
  photo_url: string | null;
  age_in_months: number | null;
  district: string | null;
  size: string | null;
  adoption_status: string;
  fit: SwipeFit | null;
  // The adopter already has an open or accepted request for this animal.
  requested: boolean;
};

export type SwipeFailure =
  | "already-swiped"
  | "not-available"
  | "no-profile"
  | "not-found"
  | "rate-limited"
  | "unavailable";

export type SwipeOutcome =
  | { ok: true }
  | { ok: false; problem: SwipeFailure; message: string };

export type SwipeFeedOutcome =
  | { ok: true; animals: SwipeAnimal[] }
  | {
      ok: false;
      problem: "no-profile" | "rate-limited" | "unavailable";
      message: string;
    };

export type SavedAnimalsOutcome =
  | { ok: true; animals: SwipeAnimal[] }
  | { ok: false; problem: "unavailable"; message: string };

export const SWIPE_MESSAGES: Record<SwipeFailure, string> = {
  "already-swiped": "You have already made a choice about this animal.",
  "not-available": "This animal is no longer available.",
  "no-profile": "Save your Matchmaker profile before swiping.",
  "not-found": "This animal is no longer in your saved list.",
  "rate-limited": "Too many requests. Please wait a moment and try again.",
  unavailable: "The service is unavailable, please try again.",
};

export function isSwipeDisposition(value: unknown): value is SwipeDisposition {
  return (
    typeof value === "string" &&
    (SWIPE_DISPOSITIONS as readonly string[]).includes(value)
  );
}

function isReason(value: unknown): value is Reason {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const reason = value as Record<string, unknown>;
  return (
    typeof reason.text === "string" &&
    typeof reason.kind === "string" &&
    (REASON_KINDS as readonly string[]).includes(reason.kind)
  );
}

function isSwipeFit(value: unknown): value is SwipeFit {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fit = value as Record<string, unknown>;
  return (
    typeof fit.score === "number" &&
    fit.score >= 0 &&
    fit.score <= 100 &&
    typeof fit.is_compatible === "boolean" &&
    Array.isArray(fit.reasons) &&
    fit.reasons.every(isReason)
  );
}

export function isSwipeAnimal(value: unknown): value is SwipeAnimal {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const animal = value as Record<string, unknown>;
  return (
    typeof animal.id === "string" &&
    typeof animal.owner_id === "string" &&
    typeof animal.owner_name === "string" &&
    typeof animal.owner_username === "string" &&
    typeof animal.name === "string" &&
    typeof animal.species === "string" &&
    (animal.photo_url === null || typeof animal.photo_url === "string") &&
    (animal.age_in_months === null ||
      typeof animal.age_in_months === "number") &&
    (animal.district === null || typeof animal.district === "string") &&
    (animal.size === null || typeof animal.size === "string") &&
    typeof animal.adoption_status === "string" &&
    (animal.fit === null || isSwipeFit(animal.fit)) &&
    typeof animal.requested === "boolean"
  );
}

// Whether the feed moves on to the next card after a swipe. An animal that was
// taken meanwhile, or already decided in another tab, can never be swiped again,
// so the feed shows the message and moves on instead of getting stuck on it.
export function movesOn(outcome: SwipeOutcome): boolean {
  return (
    outcome.ok ||
    outcome.problem === "not-available" ||
    outcome.problem === "already-swiped"
  );
}

// A press that moves less than this is a tap, so on the photo it opens the profile.
export const TAP_SLOP_PX = 8;
// How far the card must be dragged to save or pass.
export const SWIPE_DISTANCE_PX = 90;

export function isDrag(distance: number): boolean {
  return Math.abs(distance) > TAP_SLOP_PX;
}

// Dragged right saves, left passes, and a shorter drag decides nothing.
export function swipeFor(distance: number): SwipeDisposition | null {
  if (distance > SWIPE_DISTANCE_PX) return "saved";
  if (distance < -SWIPE_DISTANCE_PX) return "passed";
  return null;
}

export function reasonKindLabel(kind: ReasonKind): string {
  if (kind === "strength") return "Fits";
  if (kind === "concern") return "Worth checking";
  return "Not provided";
}
