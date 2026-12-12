"use client";

import { useEffect } from "react";

import { liveBus } from "@/lib/live-bus";

type Props = {
  applicationId: string;
  action: (applicationId: string) => Promise<number | null>;
};

// US-42: entering a conversation reads its "new message" notification, once, when the
// page opens (not for messages that arrive while it is open). The bell hears the new
// count through the tab's bus, so it goes down without drawing the page again.
export function MarkConversationRead({ applicationId, action }: Props) {
  useEffect(() => {
    const askedAt = performance.now();
    void action(applicationId).then((count) => {
      if (count !== null) {
        liveBus.emit({ name: "notifications.counted", count, askedAt });
      }
    });
  }, [applicationId, action]);

  return null;
}
