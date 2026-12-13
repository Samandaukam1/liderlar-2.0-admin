"use client";

import { createContext, useContext, useState, type ReactNode, type Dispatch, type SetStateAction } from "react";

const MobileNavigation = createContext<{ open: boolean; setOpen: Dispatch<SetStateAction<boolean>> } | null>(null);

export function MobileNavigationProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <MobileNavigation.Provider value={{ open, setOpen }}>{children}</MobileNavigation.Provider>;
}

export function useMobileNavigation() {
  const value = useContext(MobileNavigation);
  if (!value) throw new Error("MobileNavigationProvider kerak.");
  return value;
}
