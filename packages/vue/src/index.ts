/**
 * @elchi-studios/eauth-vue: EAuth for Vue 3 without Nuxt.
 *
 *   import { createApp } from "vue";
 *   import { eauth } from "@elchi-studios/eauth-vue";
 *
 *   createApp(App)
 *     .use(eauth({ clientId: "eauth_pub_...", redirectUri: location.origin + "/" }))
 *     .mount("#app");
 *
 *   // any component
 *   const { user, loading, signIn, signOut } = useEAuth();
 *   <EAuthButton text="signup" />
 *
 * The core package does the protocol; this one bridges it to refs. One
 * client per application, made at app.use: a second would hold other
 * tokens. On the server, the state stays loading and nothing touches a
 * browser API, as with Nuxt, which has its own module.
 */

import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  type App,
  type InjectionKey,
  type PropType,
  type Ref,
} from "vue";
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

export interface EAuthState {
  /** The signed-in user, or null. */
  user: Ref<EAuthUser | null>;
  /** True until the page load's sign-in or restore has finished; stays true on the server. */
  loading: Ref<boolean>;
  /** What went wrong with the last sign-in, if anything. */
  error: Ref<EAuthError | null>;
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
  /** The client; null on the server. */
  readonly client: EAuth | null;
}

export interface EAuthPluginOptions extends Omit<EAuthConfig, "onChange"> {
  /**
   * Called when a page load handled an answer from EAuth, with the path to
   * show: where the sign-in was started, or the current page without the
   * answer. Pass your router's replace, so it follows:
   * `onReturn: (path) => router.replace(path)`.
   */
  onReturn?: (returnTo: string) => void;
}

const KEY: InjectionKey<EAuthState> = Symbol("eauth");

function asError(err: unknown, message = "The sign-in failed."): EAuthError {
  return err instanceof EAuthError ? err : new EAuthError(message, "unknown", err);
}

/** The plugin: app.use(eauth(options)). */
export function eauth(options: EAuthPluginOptions) {
  return {
    install(app: App): void {
      app.provide(KEY, createState(options));
      app.component("EAuthButton", EAuthButton);
    },
  };
}

function createState(options: EAuthPluginOptions): EAuthState {
  const { onReturn, ...config } = options;
  const user = shallowRef<EAuthUser | null>(null);
  const loading = ref(true);
  const error = shallowRef<EAuthError | null>(null);
  const browser = typeof window !== "undefined" && typeof location !== "undefined";

  let client: EAuth | null = null;
  if (browser) {
    client = new EAuth({ ...config, onChange: (value) => (user.value = value) });
    const c = client;
    c.ready().then(
      (result) => {
        user.value = c.getUser();
        loading.value = false;
        if (result.returnTo !== undefined) onReturn?.(result.returnTo);
      },
      (err: unknown) => {
        const failure = asError(err);
        error.value = failure;
        loading.value = false;
        if (failure.returnTo !== undefined) onReturn?.(failure.returnTo);
      },
    );
  }
  const need = (): EAuth => {
    if (!client) throw new EAuthError("EAuth runs in the browser only.", "not_in_browser");
    return client;
  };
  const signIn = (o?: SignInOptions) => {
    error.value = null;
    return need()
      .signIn(o)
      .catch((err: unknown) => {
        // A sign-in that could not start (a loop, blocked storage) says why.
        error.value = asError(err, "The sign-in could not start.");
        throw err;
      });
  };
  return {
    user,
    loading,
    error,
    signIn,
    signUp: (o) => signIn({ ...o, prompt: "create" }),
    switchAccount: (o) => signIn({ ...o, prompt: "select_account" }),
    signOut: (o) => need().signOut(o),
    getAccessToken: () => (client ? client.getAccessToken() : Promise.resolve(null)),
    fetch: (input, init) => need().fetch(input, init),
    get client() {
      return client;
    },
  };
}

/** The auth state and actions, in any component below app.use(eauth(...)). */
export function useEAuth(): EAuthState {
  const state = inject(KEY, null);
  if (!state) throw new Error("useEAuth needs app.use(eauth({ ... })) first.");
  return state;
}

/**
 * Sign in with EAuth, as EAuth draws it: the issuer's button in the page's
 * language, which signs in through the plugin's client. Registered
 * globally by the plugin; import it to use it locally instead.
 *
 * Rendered on the server as the bare element; the browser loads button.js
 * from the issuer once and draws it. Tell Vue's template compiler that
 * eauth-button is a custom element when you write the element yourself.
 */
export const EAuthButton = defineComponent({
  name: "EAuthButton",
  props: {
    text: String as PropType<ButtonOptions["text"]>,
    theme: String as PropType<ButtonOptions["theme"]>,
    shape: String as PropType<ButtonOptions["shape"]>,
    size: String as PropType<ButtonOptions["size"]>,
    variant: String as PropType<ButtonOptions["variant"]>,
    width: Number,
    locale: String,
    loginHint: String,
    organization: String,
    returnTo: String,
    maxAge: Number,
    /** Also offer the signed-in EAuth account right away (FedCM, or EAuth's One Tap window). */
    oneTap: Boolean,
  },
  setup(props) {
    const state = useEAuth();
    const element = ref<HTMLElement | null>(null);
    const fail = (err: unknown) => (state.error.value = asError(err, "The sign-in could not start."));
    let release: (() => void) | undefined;
    onMounted(() => {
      const auth = state.client;
      if (!auth || !element.value) return;
      void auth.loadButton().catch(fail);
      if (props.oneTap) void auth.oneTap({ locale: props.locale }).catch(fail);
      release = bindButton(
        element.value,
        auth,
        () => ({
          loginHint: props.loginHint,
          organization: props.organization,
          locale: props.locale,
          returnTo: props.returnTo,
          maxAge: props.maxAge,
          signup: props.text === "signup",
        }),
        fail,
      );
    });
    onBeforeUnmount(() => release?.());
    return () =>
      h("eauth-button", {
        ref: element,
        ...buttonAttributes({
          text: props.text,
          theme: props.theme,
          shape: props.shape,
          size: props.size,
          variant: props.variant,
          width: props.width,
          locale: props.locale,
        }),
      });
  },
});
