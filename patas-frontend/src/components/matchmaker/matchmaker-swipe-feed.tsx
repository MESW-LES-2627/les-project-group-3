"use client";

import { Heart, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { AnimalPhoto } from "@/components/animal/animal-photo";
import { FitSummary } from "@/components/matchmaker/fit-summary";
import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { NamePlate } from "@/components/ui/name-plate";
import { animalSummary } from "@/lib/animal-profile";
import { personLabel } from "@/lib/username";
import {
  isDrag,
  movesOn,
  swipeFor,
  SWIPE_MESSAGES,
  type SwipeAnimal,
  type SwipeDisposition,
  type SwipeFeedOutcome,
  type SwipeOutcome,
} from "@/lib/matchmaker-swipes";

type Props = {
  initialAnimals: SwipeAnimal[];
  loadMore: () => Promise<SwipeFeedOutcome>;
  swipe: (animalId: string, disposition: SwipeDisposition) => Promise<SwipeOutcome>;
};

const CARD_FADE_DURATION_MS = 200;

export function MatchmakerSwipeFeed({ initialAnimals, loadMore, swipe }: Props) {
  const [animals, setAnimals] = useState(initialAnimals);
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pointer = useRef<{ id: number; x: number; dragging: boolean } | null>(
    null,
  );
  const current = animals[index];

  function decide(disposition: SwipeDisposition) {
    if (!current || pending) return;
    const swiped = current;
    setError(null);
    setDragX(0);
    pointer.current = null;
    startTransition(async () => {
      const result = await swipe(swiped.id, disposition);
      if (!result.ok) {
        setError(result.message);
      }
      if (!movesOn(result)) {
        return;
      }
      setLeaving(true);
      await new Promise((resolve) =>
        setTimeout(resolve, CARD_FADE_DURATION_MS),
      );
      if (index + 1 < animals.length) {
        setIndex(index + 1);
        setLeaving(false);
        return;
      }
      const next = await loadMore();
      if (!next.ok) {
        setError(next.message);
        setAnimals([]);
        setIndex(0);
        setLeaving(false);
        return;
      }
      setAnimals(next.animals);
      setIndex(0);
      setLeaving(false);
    });
  }

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if (
      pending ||
      event.button !== 0 ||
      (event.target instanceof Element && event.target.closest("button") !== null)
    ) {
      return;
    }
    pointer.current = { id: event.pointerId, x: event.clientX, dragging: false };
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const press = pointer.current;
    if (press?.id !== event.pointerId) return;
    const distance = event.clientX - press.x;
    if (!press.dragging) {
      if (!isDrag(distance)) return;
      // Captured only now, so a tap's click still reaches the photo's link; once
      // captured, the click that ends the drag goes to the card instead.
      press.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDragX(distance);
  }

  function onPointerUp(event: React.PointerEvent<HTMLElement>) {
    const press = pointer.current;
    if (press?.id !== event.pointerId) return;
    pointer.current = null;
    const disposition = press.dragging ? swipeFor(event.clientX - press.x) : null;
    if (disposition) {
      decide(disposition);
    } else {
      setDragX(0);
    }
  }

  if (!current) {
    return (
      <section aria-live="polite">
        <EmptyState
          title="You're all caught up"
          action={
            <Link href="/matchmaker?tab=saved" className={buttonClass()}>
              See saved animals
            </Link>
          }
        >
          <p>
            There are no more animals in this sample. Your passes and saves stay
            out of future swipes.
          </p>
          {error && (
            <p role="alert" className="mt-4 font-bold text-danger">
              {error}
            </p>
          )}
        </EmptyState>
      </section>
    );
  }

  const fit = current.fit;
  const rotation = Math.max(-12, Math.min(12, dragX / 18));
  // What letting go now would do.
  const verdict = dragX === 0 ? null : swipeFor(dragX);

  return (
    <section aria-label="Swipe animals" aria-busy={pending}>
      <article
        key={current.id}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointer.current = null;
          setDragX(0);
        }}
        onPointerLeave={() => {
          // A press let go outside the card before it became a drag.
          if (!pointer.current?.dragging) pointer.current = null;
        }}
        style={{
          transform: `translateX(${dragX}px) rotate(${rotation}deg)`,
          touchAction: "pan-y",
        }}
        className={`relative mx-auto max-w-xl cursor-grab select-none overflow-hidden rounded-3xl bg-surface shadow-[0_2px_4px_rgb(16_39_46/0.12),0_24px_48px_-20px_rgb(16_39_46/0.45)] transition-[opacity,transform] duration-200 motion-reduce:transition-none motion-safe:animate-rise-in active:cursor-grabbing ${
          leaving ? "opacity-0" : "opacity-100"
        }`}
      >
        {verdict ? (
          <span
            aria-hidden="true"
            className={`absolute top-6 z-10 rounded-lg px-4 py-1.5 font-sign text-4xl font-extrabold leading-tight ${
              verdict === "saved"
                ? "left-6 -rotate-6 bg-apricot text-ink"
                : "right-6 rotate-6 bg-ink text-white"
            }`}
          >
            {verdict === "saved" ? "Save" : "Pass"}
          </span>
        ) : null}
        <AnimalPhoto
          url={current.photo_url}
          name={current.name}
          species={current.species}
          href={`/animals/${current.id}`}
          className="h-64 w-full sm:h-80"
        />
        <div className="px-card pb-card">
          <h2 className="relative -mt-7">
            <Link
              href={`/animals/${current.id}`}
              className="inline-block max-w-full rounded-xl"
              draggable={false}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <NamePlate className="text-6xl motion-safe:animate-hang">
                {current.name}
              </NamePlate>
            </Link>
          </h2>
          <p className="mt-4 text-lg font-bold leading-tight">
            {animalSummary(current)}
          </p>
          <p className="mt-1 text-sm text-muted">
            Published by {personLabel(current.owner_name, current.owner_username)}
          </p>
          {fit && (
            <div className="mt-5 border-t border-line pt-5">
              <FitSummary fit={fit} />
            </div>
          )}
        </div>
      </article>

      <div className="sticky bottom-0 z-10 mx-auto mt-stack grid max-w-xl grid-cols-2 gap-3 border-t border-line bg-porcelain pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5">
        <button
          type="button"
          disabled={pending}
          aria-label={`Pass on ${current.name}`}
          onClick={() => decide("passed")}
          className={buttonClass("secondary", "lg")}
        >
          <X aria-hidden="true" className="size-6" />
          Pass
        </button>
        <button
          type="button"
          disabled={pending}
          aria-label={`Save ${current.name}`}
          onClick={() => decide("saved")}
          className={buttonClass("accent", "lg")}
        >
          <Heart aria-hidden="true" className="size-6" />
          Save
        </button>
      </div>
      {error && (
        <p role="alert" className="mx-auto mt-4 max-w-xl font-bold text-danger">
          {error}
          {error === SWIPE_MESSAGES["no-profile"] && (
            <>
              {" "}
              <Link href="/matchmaker?tab=profile" className="underline underline-offset-4">
                Create your profile
              </Link>
            </>
          )}
        </p>
      )}
    </section>
  );
}
