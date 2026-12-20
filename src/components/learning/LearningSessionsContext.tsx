"use client";

import * as React from "react";
import type { LearningSessionItem } from "./LearningSessionsList";

type LearningSessionsContextValue = {
  sessions: LearningSessionItem[];
  addOptimisticSession: (session: Omit<LearningSessionItem, "id">) => () => void;
};

const LearningSessionsContext = React.createContext<LearningSessionsContextValue | null>(null);

export function useLearningSessions() {
  return React.useContext(LearningSessionsContext);
}

export function LearningSessionsProvider({
  initialSessions,
  children,
}: {
  initialSessions: LearningSessionItem[];
  children: React.ReactNode;
}) {
  const [optimistic, setOptimistic] = React.useState<LearningSessionItem[]>([]);
  const counter = React.useRef(0);

  React.useEffect(() => {
    setOptimistic([]);
  }, [initialSessions]);

  const addOptimisticSession = React.useCallback((session: Omit<LearningSessionItem, "id">) => {
    const id = `optimistic-${counter.current++}`;
    setOptimistic((prev) => [{ ...session, id }, ...prev]);
    return () => setOptimistic((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const sessions = React.useMemo(() => {
    return [...optimistic, ...initialSessions].sort((a, b) => b.date.localeCompare(a.date));
  }, [optimistic, initialSessions]);

  const value = React.useMemo(
    () => ({ sessions, addOptimisticSession }),
    [sessions, addOptimisticSession],
  );

  return (
    <LearningSessionsContext.Provider value={value}>
      {children}
    </LearningSessionsContext.Provider>
  );
}
