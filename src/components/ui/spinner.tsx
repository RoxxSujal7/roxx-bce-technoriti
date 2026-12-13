import type React from "react"

import { cn } from "@/lib/utils"
import { Loader2 } from "lucide-react"

export function Spinner({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"svg">): React.ReactElement {
  return (
    <Loader2 aria-label="Loading" className={cn("animate-spin", className)} role="status" {...props} />
  )
}
