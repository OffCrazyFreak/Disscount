"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

interface INotificationsContext {
  /** A counter, not an open flag, so a remount can never resurrect a stale open bell. */
  openBellSignal: number;
  requestOpenBell: () => void;
}

const NotificationsContext = createContext<INotificationsContext | undefined>(
  undefined,
);

interface INotificationsProviderProps {
  children: ReactNode;
}

/** Lets a button elsewhere on the page open the bell in the header. */
export function NotificationsProvider({
  children,
}: INotificationsProviderProps) {
  const [openBellSignal, setOpenBellSignal] = useState(0);

  const requestOpenBell = useCallback(() => {
    setOpenBellSignal((signal) => signal + 1);
  }, []);

  const value = useMemo(
    () => ({ openBellSignal, requestOpenBell }),
    [openBellSignal, requestOpenBell],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (context === undefined) {
    throw new Error(
      "useNotifications must be used within a NotificationsProvider",
    );
  }
  return context;
}
