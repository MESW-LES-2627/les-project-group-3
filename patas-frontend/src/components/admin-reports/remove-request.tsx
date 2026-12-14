"use client";

import { removeAdminRequestAction } from "@/app/admin/reports/actions";
import { AdminRemovalDialog } from "@/components/admin-reports/admin-removal-dialog";

export function RemoveRequest({
  reportId,
  source,
}: {
  reportId: string;
  source: "requests" | "messages";
}) {
  return (
    <AdminRemovalDialog
      triggerLabel="Remove request"
      dialogTitle="Remove this request?"
      dialogDescription="Any open or accepted adoption request will be closed, all pending reports for this request and its conversation will be resolved, and any reserved animal will be made available again. This action cannot be reversed."
      onSubmitReason={(reason) =>
        removeAdminRequestAction(reportId, reason, source)
      }
    />
  );
}
