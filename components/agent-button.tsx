"use client"

import { Bot } from "lucide-react"
import { useSidebar } from "@/components/ui/sidebar"

export function AgentButton() {
  const { open, openMobile, isMobile, toggleSidebar } = useSidebar()
  const isOpen = isMobile ? openMobile : open

  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label="Toggle agent panel"
      aria-expanded={isOpen}
      className="inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:size-11"
    >
      <Bot className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}
