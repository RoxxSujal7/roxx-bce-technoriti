"use client"

import React from "react"
import HalftoneWordmarkFooter from "./halftone-wordmark-footer"

export default function HalftoneWordmarkFooterDemo() {
  return (
    <div className="w-full">
      <HalftoneWordmarkFooter
        wordmark="technoriti '27"
        label="TECHNORITI '27"
        meta="BCE BHAGALPUR · INDIA · 2027"
        palette={{ background: "#000000", ink: "#F0EBF3", warm: "#6071e4" }}
      />
    </div>
  )
}
