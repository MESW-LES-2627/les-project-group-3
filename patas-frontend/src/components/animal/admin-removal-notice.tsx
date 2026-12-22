import { Notice } from "@/components/ui/notice";

export function AdminRemovalNotice({
  reason,
  subject = "listing",
  announce = true,
}: {
  reason: string | null;
  subject?: "listing" | "request";
  // Off in a list of the reader's own listings, where each one would interrupt.
  announce?: boolean;
}) {
  return (
    <Notice tone="danger" role={announce ? "alert" : undefined}>
      <p className="font-bold">
        {`This ${subject} has been removed by an administrator.`}
      </p>
      {reason ? <p>{`Reason: ${reason}`}</p> : null}
    </Notice>
  );
}
