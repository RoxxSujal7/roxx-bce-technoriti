"use client";

import * as React from "react";

const PublicPortalContainerContext = React.createContext<HTMLElement | null>(
  null
);

export function PublicPortalProvider({
  container,
  children,
}: {
  container: HTMLElement | null;
  children: React.ReactNode;
}) {
  return (
    <PublicPortalContainerContext.Provider value={container}>
      {children}
    </PublicPortalContainerContext.Provider>
  );
}

export function usePublicPortalContainer(
  explicitContainer?: HTMLElement | null
): HTMLElement | undefined {
  const contextContainer = React.useContext(PublicPortalContainerContext);
  if (explicitContainer !== undefined) {
    return explicitContainer ?? undefined;
  }
  return contextContainer ?? undefined;
}
