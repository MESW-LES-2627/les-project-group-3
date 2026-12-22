import Link from "next/link";
import type { ReactNode } from "react";

import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { AnimalPhoto } from "@/components/animal/animal-photo";
import { RequestStatusTag } from "@/components/ui/status-tag";

// Fixed locale and time zone: the server and the browser print the same text.
const DATE = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

type RequestCardProps = {
  request: {
    animal_id: string;
    animal_name: string;
    animal_photo_url: string | null;
    status: string;
    created_at: string;
    is_removed_by_admin?: boolean;
    admin_removal_reason?: string | null;
  };
  // "Sent" or "Received", before the date.
  dated: string;
  // Who asked, on the owner's side.
  who?: ReactNode;
  // Under the date.
  aside?: ReactNode;
  children: ReactNode;
};

// One request, the same on the Sent and the Received list; each list fills the rest.
export function RequestCard({
  request,
  dated,
  who,
  aside,
  children,
}: RequestCardProps) {
  return (
    <li className="grid gap-5 rounded-2xl bg-surface p-5 shadow-card sm:p-7">
      <div className="flex items-start gap-4 sm:gap-6">
        <AnimalPhoto
          url={request.animal_photo_url}
          name={request.animal_name}
          href={`/animals/${request.animal_id}`}
          className="size-24 shrink-0 rounded-xl sm:size-36"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <h3 className="min-w-0 break-words font-sign text-4xl font-extrabold leading-none sm:text-5xl">
              <Link
                href={`/animals/${request.animal_id}`}
                className="hover:text-cobalt"
              >
                {request.animal_name}
              </Link>
            </h3>
            <RequestStatusTag status={request.status} />
          </div>
          <p className="mt-2 text-muted">
            {who ? <>{who}. </> : null}
            {dated} {DATE.format(new Date(request.created_at))}
          </p>
          {aside ? <div className="-ml-3.5 mt-1">{aside}</div> : null}
        </div>
      </div>
      {request.is_removed_by_admin ? (
        <AdminRemovalNotice
          subject="request"
          reason={request.admin_removal_reason ?? null}
        />
      ) : null}
      {children}
    </li>
  );
}

// What one side wrote to the other.
export function RequestNote({
  title,
  children,
}: {
  title: string;
  children: string;
}) {
  return (
    <div>
      <p className="font-bold">{title}</p>
      <p className="mt-0.5 max-w-prose whitespace-pre-wrap break-words text-muted">
        {children}
      </p>
    </div>
  );
}
