export function AdminRemovalNotice({
  reason,
  subject = "listing",
}: {
  reason: string | null;
  subject?: "listing" | "request";
}) {
  return (
    <p
      role="alert"
      className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      {`This ${subject} has been removed by an administrator.`}
      {reason ? ` Reason: ${reason}` : null}
    </p>
  );
}
