"use client";

import { logoutAction } from "@/lib/admin-actions";
import { clearAdminChatStorage } from "@/components/admin-chat-provider";
import { Button } from "@/components/ui/button";

export function AdminSignOutButton() {
  return (
    <form action={logoutAction} onSubmit={clearAdminChatStorage}>
      <Button type="submit" variant="ghost" size="sm" className="max-md:min-h-11">
        Sair
      </Button>
    </form>
  );
}
