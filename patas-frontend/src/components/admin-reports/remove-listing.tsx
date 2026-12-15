"use client";

import { removeAdminListingAction } from "@/app/admin/reports/actions";
import { AdminRemovalDialog } from "@/components/admin-reports/admin-removal-dialog";

export function RemoveListing({ reportId }: { reportId: string }) {
  return (
    <AdminRemovalDialog
      triggerLabel="Remove listing"
      dialogTitle="Remove this listing?"
      dialogDescription="The listing will be hidden from public pages, all pending reports will be resolved, and open adoption requests will be closed. This action cannot be reversed."
      onSubmitReason={(reason) => removeAdminListingAction(reportId, reason)}
    />
  );
}
