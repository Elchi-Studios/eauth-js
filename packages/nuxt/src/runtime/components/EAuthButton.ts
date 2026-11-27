import { defineComponent, h, onBeforeUnmount, onMounted, ref, type PropType } from "vue";
import { useNuxtApp } from "#imports";
import { EAuthError, bindButton, buttonAttributes, type ButtonOptions } from "@elchi-studios/eauth";
import { useEAuthState } from "../state.js";

/**
 * Sign in with EAuth, as EAuth draws it: the issuer's button in the page's
 * language, which signs in through the module's client.
 *
 *   <EAuthButton />
 *   <EAuthButton text="signup" theme="dark" shape="pill" />
 *
 * Rendered on the server as the bare element; the browser loads button.js
 * from the issuer once and draws it.
 */
export default defineComponent({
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
    const nuxtApp = useNuxtApp();
    const { error } = useEAuthState();
    const element = ref<HTMLElement | null>(null);
    const fail = (err: unknown) => {
      error.value = err instanceof EAuthError ? err : new EAuthError("The sign-in could not start.", "unknown", err);
    };
    let release: (() => void) | undefined;
    onMounted(() => {
      const auth = nuxtApp.$eauth;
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
