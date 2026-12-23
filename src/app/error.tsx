"use client";

import { Notice } from "@/ui/Notice";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Notice title="The page could not be opened" action={{ label: "Try again", onClick: reset }}>
      Something went wrong on our side. Your chats are safe.
    </Notice>
  );
}
