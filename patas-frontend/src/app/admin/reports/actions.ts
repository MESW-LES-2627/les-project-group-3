"use server";

import { revalidatePath } from "next/cache";

import { UUID_PATTERN } from "@/lib/adoption-api";
import {
  AdminReportsApiError,
  dismissAdminListingReport,
  dismissAdminMessageReport,
  dismissAdminRequestReport,
  removeAdminListing,
  removeAdminMessageRequest,
  removeAdminRequest,
  suspendAdminUser,
} from "@/lib/reports-api";

export async function removeAdminListingAction(
  reportId: unknown,
  reason: unknown,
) {
  if (typeof reportId !== "string" || !UUID_PATTERN.test(reportId)) {
    return { ok: false as const, message: "This listing report is invalid." };
  }
  if (typeof reason !== "string" || !reason.trim()) {
    return { ok: false as const, message: "Please provide a removal reason." };
  }

  try {
    const removal = await removeAdminListing(reportId, reason);
    revalidatePath("/admin/reports");
    revalidatePath("/animals");
    revalidatePath("/animals/mine");
    revalidatePath(`/animals/${removal.animal_id}`);
    revalidatePath("/matchmaker");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof AdminReportsApiError && error.status === 404) {
      return {
        ok: false as const,
        message: "This report is no longer pending.",
      };
    }
    if (error instanceof AdminReportsApiError && error.detail) {
      return { ok: false as const, message: error.detail };
    }
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to remove listing. Please try again.",
    };
  }
}

export async function dismissAdminListingReportAction(reportId: unknown) {
  return runDismissAction(reportId, dismissAdminListingReport);
}

export async function dismissAdminRequestReportAction(reportId: unknown) {
  return runDismissAction(reportId, dismissAdminRequestReport);
}

export async function dismissAdminMessageReportAction(reportId: unknown) {
  return runDismissAction(reportId, dismissAdminMessageReport);
}

async function runDismissAction(
  reportId: unknown,
  dismiss: (id: string) => Promise<void>,
) {
  if (typeof reportId !== "string" || !UUID_PATTERN.test(reportId)) {
    return { ok: false as const, message: "This report is invalid." };
  }

  try {
    await dismiss(reportId);
    revalidatePath("/admin/reports");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof AdminReportsApiError && error.status === 404) {
      return {
        ok: false as const,
        message: "This report is no longer pending.",
      };
    }
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to dismiss report. Please try again.",
    };
  }
}

export async function removeAdminRequestAction(
  reportId: unknown,
  reason: unknown,
  source: "requests" | "messages",
) {
  if (typeof reportId !== "string" || !UUID_PATTERN.test(reportId)) {
    return { ok: false as const, message: "This report is invalid." };
  }
  if (typeof reason !== "string" || !reason.trim()) {
    return { ok: false as const, message: "Please provide a removal reason." };
  }

  try {
    if (source === "messages") {
      await removeAdminMessageRequest(reportId, reason);
    } else {
      await removeAdminRequest(reportId, reason);
    }
    revalidatePath("/admin/reports");
    revalidatePath("/requests");
    revalidatePath("/conversations");
    revalidatePath("/animals");
    revalidatePath("/animals/mine");
    revalidatePath("/matchmaker");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof AdminReportsApiError && error.status === 404) {
      return {
        ok: false as const,
        message: "This report is no longer pending.",
      };
    }
    if (error instanceof AdminReportsApiError && error.detail) {
      return { ok: false as const, message: error.detail };
    }
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to remove request. Please try again.",
    };
  }
}

export async function suspendAdminUserAction(userId: unknown) {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    return { ok: false as const, message: "This user is invalid." };
  }

  try {
    await suspendAdminUser(userId);
    revalidatePath("/admin/reports");
    revalidatePath("/animals");
    revalidatePath("/animals/mine");
    revalidatePath("/matchmaker");
    revalidatePath("/requests");
    revalidatePath("/conversations");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof AdminReportsApiError && error.status === 404) {
      return {
        ok: false as const,
        message: "This user could not be found.",
      };
    }
    if (error instanceof AdminReportsApiError && error.detail) {
      return { ok: false as const, message: error.detail };
    }
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to suspend user. Please try again.",
    };
  }
}
