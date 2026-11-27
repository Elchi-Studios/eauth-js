/**
 * @elchi-studios/eauth-react: EAuth for React.
 *
 * One provider at the root, one hook anywhere below it:
 *
 *   <EAuthProvider clientId="eauth_pub_..." redirectUri={location.origin + "/"}>
 *     <App />
 *   </EAuthProvider>
 *
 *   const { user, signIn, signOut } = useEAuth();
 *
 * The core package does the protocol; this one only bridges it to React
 * state. Works with React 18 and 19, in StrictMode too: the provider starts
 * one sign-in however often React mounts it.
 *
 * The directive below marks the module as client code for frameworks with
 * server components, such as the Next.js App Router, so the provider can be
 * used straight from a server layout. Other bundlers ignore it.
 */

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  EAuth,
  EAuthError,
  bindButton,
  buttonAttributes,
  type ButtonOptions,
  type EAuthConfig,
  type EAuthOrganization,
  type EAuthUser,
  type ReadyResult,
  type SignInOptions,
  type SignOutOptions,
} from "@elchi-studios/eauth";

export { EAuth, EAuthError };
export type { ButtonOptions, EAuthConfig, EAuthOrganization, EAuthUser, ReadyResult, SignInOptions, SignOutOptions };

export interface EAuthContextValue {
  /** The signed-in user, or null. */
  user: EAuthUser | null;
  /** True until the page load's sign-in or restore has finished. */
  loading: boolean;
  /** What went wrong with the last sign-in, if anything. */
  error: EAuthError | null;
  signIn: (options?: SignInOptions) => Promise<void>;
  /** EAuth's sign-up form: signIn with prompt "create". */
  signUp: (options?: Omit<SignInOptions, "prompt">) => Promise<void>;
  /** EAuth's account chooser, to change accounts or add one. */
  switchAccount: (options?: Omit<SignInOptions, "prompt">) => Promise<void>;
  signOut: (options?: SignOutOptions) => Promise<void>;
  /** A valid access token for your own API, or null. */
  getAccessToken: () => Promise<string | null>;
  /** fetch with the access token attached. Only for your own API. */
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** The client, for anything the context does not expose. */
  client: EAuth;
  /** @internal How the components report a sign-in that could not start. */
  setError?: (error: EAuthError | null) => void;
}

const Context = createContext<EAuthContextValue | null>(null);

export interface EAuthProviderProps extends Omit<EAuthConfig, "onChange"> {
  children?: ReactNode;
  /** Shown instead of children while the session is being established. */
  fallback?: ReactNode;
  /**
   * Called when a page load handled an answer from EAuth, with the path to
   * show: where the sign-in was started, or the current page without the
   * answer. The default replaces the address and tells the router with a
   * popstate event, which React Router and most others follow. Pass your
   * router's navigation for anything else.
   */
  onReturn?: (returnTo: string) => void;
}

function defaultReturn(returnTo: string): void {
  if (returnTo !== location.pathname + location.search + location.hash) {
    history.replaceState(history.state, "", returnTo);
  }
  // Routers read the address when they start, which may have been before
  // EAuth's answer was removed from it. A popstate event makes them read it
  // again.
  window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
}

export function EAuthProvider({ children, fallback, onReturn, ...config }: EAuthProviderProps) {
  const [user, setUser] = useState<EAuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<EAuthError | null>(null);

  // One client for the provider's life. A new one on every render would
  // forget the tokens it holds in memory and sign the person out. The
  // configuration is read once, at the first render.
  const [client] = useState(() => new EAuth({ ...config, onChange: setUser }));

  useEffect(() => {
    let cancelled = false;
    client.ready().then(
      (result) => {
        if (cancelled) return;
        setUser(client.getUser());
        setLoading(false);
        if (result.returnTo !== undefined) (onReturn ?? defaultReturn)(result.returnTo);
      },
      (err: unknown) => {
        if (cancelled) return;
        const failure = err instanceof EAuthError ? err : new EAuthError("The sign-in failed.", "unknown", err);
        setError(failure);
        setLoading(false);
        if (failure.returnTo !== undefined) (onReturn ?? defaultReturn)(failure.returnTo);
      },
    );
    return () => {
      cancelled = true;
    };
    // onReturn is read when the sign-in completes, once; a new function on
    // every render must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const signIn = useCallback(
    (options?: SignInOptions) => {
      setError(null);
      return client.signIn(options).catch((err: unknown) => {
        // A sign-in that could not start (a loop, blocked storage) says why.
        setError(err instanceof EAuthError ? err : new EAuthError("The sign-in could not start.", "unknown", err));
        throw err;
      });
    },
    [client],
  );
  const signUp = useCallback(
    (options?: Omit<SignInOptions, "prompt">) => signIn({ ...options, prompt: "create" }),
    [signIn],
  );
  const switchAccount = useCallback(
    (options?: Omit<SignInOptions, "prompt">) => signIn({ ...options, prompt: "select_account" }),
    [signIn],
  );
  const signOut = useCallback((options?: SignOutOptions) => client.signOut(options), [client]);
  const getAccessToken = useCallback(() => client.getAccessToken(), [client]);
  const authFetch = useCallback(
    (input: RequestInfo | URL, init?: RequestInit) => client.fetch(input, init),
    [client],
  );

  const value = useMemo<EAuthContextValue>(
    () => ({ user, loading, error, signIn, signUp, switchAccount, signOut, getAccessToken, fetch: authFetch, client, setError }),
    [user, loading, error, signIn, signUp, switchAccount, signOut, getAccessToken, authFetch, client],
  );

  return <Context.Provider value={value}>{loading && fallback !== undefined ? fallback : children}</Context.Provider>;
}

/** The auth state and actions. Must be used below EAuthProvider. */
export function useEAuth(): EAuthContextValue {
  const value = useContext(Context);
  if (!value) throw new Error("useEAuth must be used inside <EAuthProvider>.");
  return value;
}

/** Renders its children only when somebody is signed in. */
export function SignedIn({ children }: { children: ReactNode }) {
  const { user, loading } = useEAuth();
  return !loading && user ? <>{children}</> : null;
}

/** Renders its children only when nobody is signed in. */
export function SignedOut({ children }: { children: ReactNode }) {
  const { user, loading } = useEAuth();
  return !loading && !user ? <>{children}</> : null;
}

/**
 * Sends the person to the sign-in page.
 *
 * A button and not a link: the address is built at click time from a fresh
 * PKCE pair, so there is no URL for an href that would still be valid when
 * clicked.
 */
export function SignInButton({
  children = "Sign in",
  className,
  ...options
}: SignInOptions & { children?: ReactNode; className?: string }) {
  const { signIn } = useEAuth();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        signIn(options).catch(() => setBusy(false));
      }}
    >
      {children}
    </button>
  );
}

/** Signs out; with endSession at EAuth too. */
export function SignOutButton({
  children = "Sign out",
  className,
  ...options
}: SignOutOptions & { children?: ReactNode; className?: string }) {
  const { signOut } = useEAuth();
  return (
    <button type="button" className={className} onClick={() => void signOut(options)}>
      {children}
    </button>
  );
}

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "eauth-button": Record<string, unknown> & { ref?: unknown };
    }
  }
}

export interface EAuthButtonProps extends ButtonOptions, Omit<SignInOptions, "prompt"> {
  className?: string;
  /** Also offer the signed-in EAuth account right away (FedCM, or EAuth's One Tap window). */
  oneTap?: boolean;
}

/**
 * Sign in with EAuth, as EAuth draws it: the issuer's button in the page's
 * language, which signs in through this provider's client.
 *
 *   <EAuthButton />                    Sign in with EAuth
 *   <EAuthButton text="signup" />      Sign up with EAuth (the sign-up form)
 *   <EAuthButton theme="dark" shape="pill" size="medium" />
 *
 * Loads button.js from the issuer once; allow it with script-src.
 */
export function EAuthButton({ text, theme, shape, size, variant, width, locale, className, oneTap, ...options }: EAuthButtonProps) {
  const { client, setError } = useEAuth();
  const ref = useRef<HTMLElement>(null);
  // The latest options, read at the press, so the binding is made once.
  const latest = useRef({ ...options, locale, signup: text === "signup" });
  latest.current = { ...options, locale, signup: text === "signup" };

  useEffect(() => {
    void client.loadButton().catch((err: unknown) => setError?.(err as EAuthError));
  }, [client, setError]);

  useEffect(() => {
    if (oneTap) void client.oneTap({ locale }).catch((err: unknown) => setError?.(err as EAuthError));
    // Once per page: the core offers it at most once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, oneTap]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return bindButton(element, client, () => latest.current, (err) => setError?.(err));
  }, [client, setError]);

  return (
    <eauth-button
      ref={ref}
      className={className}
      {...buttonAttributes({ text, theme, shape, size, variant, width, locale })}
    />
  );
}
