"use client";

import * as React from "react";
import type { HistoryLog } from "./TrackerHistory";

type TrackerActivityContextValue = {
  logs: HistoryLog[];
  addOptimisticLog: (log: Omit<HistoryLog, "id">) => () => void;
};

const TrackerActivityContext = React.createContext<TrackerActivityContextValue | null>(null);

export function useTrackerActivity() {
  return React.useContext(TrackerActivityContext);
}

export function TrackerActivityProvider({
  initialLogs,
  children,
}: {
  initialLogs: HistoryLog[];
  children: React.ReactNode;
}) {
  const [optimistic, setOptimistic] = React.useState<HistoryLog[]>([]);
  const counter = React.useRef(0);

  React.useEffect(() => {
    setOptimistic([]);
  }, [initialLogs]);

  const addOptimisticLog = React.useCallback((log: Omit<HistoryLog, "id">) => {
    const id = `optimistic-${counter.current++}`;
    setOptimistic((prev) => [{ ...log, id }, ...prev]);
    return () => setOptimistic((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const logs = React.useMemo(() => {
    return [...optimistic, ...initialLogs].sort((a, b) => b.date.localeCompare(a.date));
  }, [optimistic, initialLogs]);

  const value = React.useMemo(
    () => ({ logs, addOptimisticLog }),
    [logs, addOptimisticLog],
  );

  return (
    <TrackerActivityContext.Provider value={value}>{children}</TrackerActivityContext.Provider>
  );
}
