"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export const TypingIndicator = React.memo<{ className?: string }>(
  ({ className }) => {
    const [dotCount, setDotCount] = useState(0);

    useEffect(() => {
      const interval = setInterval(() => {
        setDotCount((prev) => (prev + 1) % 4);
      }, 400);
      return () => clearInterval(interval);
    }, []);

    return (
      <div className={cn("flex items-center gap-1 px-1 pt-1", className)}>
        <span className="text-base text-[#6e6e68]">Thinking</span>
        <span className="flex gap-0.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 w-1.5 rounded-full bg-[#6e6e68] transition-all duration-200",
                dotCount > i ? "opacity-100" : "opacity-30"
              )}
              style={{
                transform: dotCount > i ? "scale(1)" : "scale(0.75)",
              }}
            />
          ))}
        </span>
      </div>
    );
  }
);

TypingIndicator.displayName = "TypingIndicator";