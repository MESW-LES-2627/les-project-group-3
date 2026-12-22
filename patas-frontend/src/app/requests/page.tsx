import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ReceivedRequestList } from "@/components/adoption/received-request-list";
import { SentRequestList } from "@/components/adoption/sent-request-list";
import { submitReportAction } from "@/app/reports/actions";
import { LinkTabs } from "@/components/ui/link-tabs";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { getMyRequests, getReceivedRequests } from "@/lib/adoption-api";
import { auth } from "@/lib/auth";
import { getActiveReportTargets } from "@/lib/reports-api";

import {
  answerRequestAction,
  confirmHandoverAction,
  loadTimelineAction,
  withdrawRequestAction,
} from "./actions";

export const metadata: Metadata = {
  title: "Requests | Patas",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function RequestsContent({ searchParams }: Props) {
  const params = await searchParams;
  const received = params.view === "received";

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }

  if (received) {
    const mine = await getReceivedRequests();
    if (mine.kind === "unavailable") {
      return (
        <>
          <RequestTabs received />
          <Notice tone="warn">
            Your requests are not available right now, please try again later.
          </Notice>
        </>
      );
    }

    const activeReportTargets = await getActiveReportTargets();
    return (
      <>
        <RequestTabs received />
        <section aria-labelledby="received-heading">
          <h2 id="received-heading" className="sr-only">
            Received
          </h2>
          <ReceivedRequestList
            requests={mine.requests}
            answer={answerRequestAction}
            confirmHandover={confirmHandoverAction}
            loadTimeline={loadTimelineAction}
            report={submitReportAction}
            activeReportTargets={activeReportTargets}
          />
        </section>
      </>
    );
  }

  const mine = await getMyRequests();
  if (mine.kind === "unavailable") {
    return (
      <>
        <RequestTabs received={false} />
        <Notice tone="warn">
          Your requests are not available right now, please try again later.
        </Notice>
      </>
    );
  }

  return (
    <>
      <RequestTabs received={false} />
      <section aria-labelledby="sent-heading">
        <h2 id="sent-heading" className="sr-only">
          Sent
        </h2>
        <SentRequestList
          requests={mine.requests}
          withdraw={withdrawRequestAction}
          confirmHandover={confirmHandoverAction}
          loadTimeline={loadTimelineAction}
        />
      </section>
    </>
  );
}

function RequestTabs({ received }: { received: boolean }) {
  return (
    <LinkTabs
      label="Request type"
      tabs={[
        { href: "/requests", label: "Sent", current: !received },
        {
          href: "/requests?view=received",
          label: "Received",
          current: received,
        },
      ]}
    />
  );
}

// Each list is request-time data and is rendered on the server inside Suspense.
export default function RequestsPage({ searchParams }: Props) {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Requests" peek="rabbit">
        <p>
          Follow the requests you sent and see who wants to adopt your animals.
        </p>
      </PageBand>
      <PageBody width="reading">
        <Suspense fallback={<Loading>Loading your requests…</Loading>}>
          <RequestsContent searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
