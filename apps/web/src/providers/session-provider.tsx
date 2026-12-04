import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  toClientSession,
  type AuthClientSession,
  type ClientSessionResult,
} from "@auth/shared";
import { authClient } from "@/lib/auth-client";
import { useAnalytics } from "@/providers/analytics-provider";

type SessionContextValue = {
  session: ClientSessionResult;
  isPending: boolean;
  isRefetching: boolean;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  children,
  initialSession,
}: {
  children: ReactNode;
  initialSession: ClientSessionResult;
}) {
  const liveSession = authClient.useSession();
  const posthog = useAnalytics();
  const lastResolvedSession = useRef(initialSession);
  const normalizedSession = toClientSession(
    liveSession.data as AuthClientSession | null | undefined,
  );

  if (!liveSession.isPending && !liveSession.error) {
    lastResolvedSession.current = normalizedSession;
  }

  const session =
    liveSession.isPending || liveSession.error
      ? lastResolvedSession.current
      : normalizedSession;

  useEffect(() => {
    const user = session?.user;
    const userId =
      typeof user?.id === "string" && user.id.trim() ? user.id.trim() : null;

    if (!posthog) return;
    const previousUserId = posthog.get_property("$user_id");
    if (previousUserId && previousUserId !== userId) posthog.reset();
    if (!userId || !user) return;

    posthog.identify(userId, {
      role: session.primaryRoleSlug,
      ...(typeof user.email === "string" && user.email.trim()
        ? { email: user.email.trim() }
        : {}),
      ...(typeof user.name === "string" && user.name.trim()
        ? { name: user.name.trim() }
        : {}),
      ...(typeof user.plan === "string" && user.plan.trim()
        ? { plan: user.plan.trim() }
        : {}),
    });
  }, [posthog, session]);

  return (
    <SessionContext.Provider
      value={{
        session,
        isPending: liveSession.isPending,
        isRefetching: liveSession.isRefetching,
        refresh: liveSession.refetch,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within SessionProvider");
  }

  return context;
}
