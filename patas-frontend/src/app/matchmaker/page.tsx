import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { buttonClass } from "@/components/ui/button-class";
import type { PeekingSpecies } from "@/components/brand/animals";
import { FormSkeleton } from "@/components/matchmaker/form-skeleton";
import { MatchmakerSavedList } from "@/components/matchmaker/matchmaker-saved-list";
import { MatchmakerProfileForm } from "@/components/matchmaker/matchmaker-profile-form";
import { MatchmakerSwipeFeed } from "@/components/matchmaker/matchmaker-swipe-feed";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkTabs } from "@/components/ui/link-tabs";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { auth } from "@/lib/auth";
import { getMatchmakerProfile } from "@/lib/matchmaker-api";
import { VISITOR_WORDING } from "@/lib/matchmaker-profile";
import { getSavedAnimals, getSwipeFeed } from "@/lib/matchmaker-swipes-api";
import { readVisitorAnswers } from "@/lib/visitor-answers-api";

import {
  clearVisitorAnswersAction,
  deleteProfileAction,
  recordSwipeAction,
  removeSavedAnimalAction,
  saveProfileAction,
  saveVisitorAnswersAction,
  swipeFeedAction,
} from "./actions";
import { requestToAdoptAction } from "@/app/animals/[id]/actions";

export const metadata: Metadata = {
  title: "Matchmaker | Patas",
};

async function SavedProfileForm() {
  const saved = await getMatchmakerProfile();
  return (
    <MatchmakerProfileForm
      saved={saved}
      save={saveProfileAction}
      remove={deleteProfileAction}
    />
  );
}

// Placeholder wording: the team still has to agree on it (ADR 0034).
function VisitorNote() {
  return (
    <Notice className="mb-section max-w-3xl">
      Your answers stay only in this browser and are forgotten when you close
      it. Nothing is saved on our servers.{" "}
      <Link href="/register" className="link">
        Create an account
      </Link>{" "}
      to keep them.
    </Notice>
  );
}

// A visitor's answers live in their session cookie, never in the backend (ADR 0034).
async function VisitorProfileForm() {
  const answers = await readVisitorAnswers();
  return (
    <>
      <VisitorNote />
      <MatchmakerProfileForm
        saved={answers && { ...answers, district: null }}
        save={saveVisitorAnswersAction}
        remove={clearVisitorAnswersAction}
        wording={VISITOR_WORDING}
        askDistrict={false}
      />
    </>
  );
}

// Swiping and saving keep a list per person, so they need an account.
function SignInPrompt() {
  return (
    <EmptyState
      title="Log in to swipe and save animals"
      species="rabbit"
      action={
        <>
          <Link href="/login" className={buttonClass()}>
            Log in
          </Link>
          <Link href="/register" className={buttonClass("secondary")}>
            Join Patas
          </Link>
        </>
      }
    >
      <p>Your swipes and saved animals are kept in your account.</p>
    </EmptyState>
  );
}

function MatchmakerTabs({ selected }: { selected: MatchmakerTab }) {
  const tabs: { id: MatchmakerTab; label: string }[] = [
    { id: "profile", label: "Edit profile" },
    { id: "swipe", label: "Swipe animals" },
    { id: "saved", label: "Saved animals" },
  ];
  return (
    <LinkTabs
      label="Matchmaker"
      tabs={tabs.map((tab) => ({
        href: tab.id === "profile" ? "/matchmaker" : `/matchmaker?tab=${tab.id}`,
        label: tab.label,
        current: selected === tab.id,
      }))}
    />
  );
}

type MatchmakerTab = "profile" | "swipe" | "saved";

function requestedTab(value: string | string[] | undefined): MatchmakerTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return tab === "swipe" || tab === "saved" ? tab : "profile";
}

async function SwipeTab() {
  const profile = await getMatchmakerProfile();
  if (profile === null) {
    return (
      <EmptyState
        title="Create your Matchmaker profile first"
        species="cat"
        action={
          <Link href="/matchmaker" className={buttonClass()}>
            Create profile
          </Link>
        }
      >
        <p>We use your home and routine to put the best-fitting animals first.</p>
      </EmptyState>
    );
  }
  const feed = await getSwipeFeed();
  if (!feed.ok) {
    return (
      <Notice tone="danger" role="alert">
        {feed.message}
      </Notice>
    );
  }
  return (
    <MatchmakerSwipeFeed
      initialAnimals={feed.animals}
      loadMore={swipeFeedAction}
      swipe={recordSwipeAction}
    />
  );
}

async function SavedTab() {
  const saved = await getSavedAnimals();
  if (!saved.ok) {
    return (
      <Notice tone="danger" role="alert">
        {saved.message}
      </Notice>
    );
  }
  return (
    <MatchmakerSavedList
      initialAnimals={saved.animals}
      remove={removeSavedAnimalAction}
      request={requestToAdoptAction}
    />
  );
}

function LoadingPanel({ tab }: { tab: MatchmakerTab }) {
  if (tab === "profile") return <FormSkeleton />;
  return <Loading>Loading Matchmaker…</Loading>;
}

function TabContent({
  tab,
  signedIn,
}: {
  tab: MatchmakerTab;
  signedIn: boolean;
}) {
  if (!signedIn) {
    return tab === "profile" ? <VisitorProfileForm /> : <SignInPrompt />;
  }
  if (tab === "swipe") return <SwipeTab />;
  if (tab === "saved") return <SavedTab />;
  return <SavedProfileForm />;
}

function PageSkeleton() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Matchmaker" />
      <PageBody>
        <Loading>Loading Matchmaker…</Loading>
      </PageBody>
    </main>
  );
}

async function MatchmakerContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tab = requestedTab((await searchParams).tab);
  const session = await auth.api.getSession({ headers: await headers() });
  const signedIn = session !== null;
  const titles: Record<
    MatchmakerTab,
    { title: string; description: string; peek: PeekingSpecies }
  > = {
    profile: {
      title: "Tell us about your home",
      peek: "dog",
      description: signedIn
        ? "Answer these once and the Matchmaker can suggest animals that fit your life. You can change your answers whenever you like."
        : "Answer a few questions and see how well each animal fits your home. No account needed.",
    },
    swipe: {
      title: "Find your best fit",
      peek: "rabbit",
      description:
        "Meet animals ranked for your home. Swipe right to save one or left to pass, or use the buttons.",
    },
    saved: {
      title: "Animals you saved",
      peek: "dog",
      description:
        "Come back to your saved animals and send an adoption request when you are ready.",
    },
  };
  const page = titles[tab];

  return (
    <main className="flex flex-1 flex-col">
      <PageBand title={page.title} peek={page.peek}>
        <p>{page.description}</p>
      </PageBand>
      <PageBody>
        <MatchmakerTabs selected={tab} />
        <Suspense fallback={<LoadingPanel tab={tab} />}>
          <TabContent tab={tab} signedIn={signedIn} />
        </Suspense>
      </PageBody>
    </main>
  );
}

export default function MatchmakerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MatchmakerContent searchParams={searchParams} />
    </Suspense>
  );
}
