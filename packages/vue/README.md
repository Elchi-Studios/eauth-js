# @elchi-studios/eauth-vue

Sign in with [EAuth](https://eauth.me) in Vue 3 without Nuxt. A plugin, a
composable and the Sign in with EAuth button. The protocol is done by
[`@elchi-studios/eauth`](https://www.npmjs.com/package/@elchi-studios/eauth);
this package connects it to refs. For Nuxt, use
[`@elchi-studios/eauth-nuxt`](https://www.npmjs.com/package/@elchi-studios/eauth-nuxt).

## Install

```bash
npm install @elchi-studios/eauth-vue
```

Create the application at [panel.elchi.dev](https://panel.elchi.dev) as a
**public** client and register the redirect URI exactly as you pass it,
trailing slash included.

## Use

```ts
import { createApp } from "vue";
import { eauth } from "@elchi-studios/eauth-vue";
import { router } from "./router";
import App from "./App.vue";

createApp(App)
  .use(router)
  .use(eauth({
    clientId: "eauth_pub_...",
    redirectUri: location.origin + "/",
    onReturn: (path) => router.replace(path),
  }))
  .mount("#app");
```

```vue
<script setup lang="ts">
import { useEAuth } from "@elchi-studios/eauth-vue";
const { user, loading, signOut } = useEAuth();
</script>

<template>
  <p v-if="loading">One moment</p>
  <template v-else-if="user">
    <p>Hello {{ user.name }}</p>
    <button type="button" @click="signOut()">Sign out</button>
  </template>
  <EAuthButton v-else />
</template>
```

`user`, `loading` and `error` are refs. `signIn`, `signUp` (the sign-up
form), `switchAccount` (the account chooser), `signOut`,
`getAccessToken` and `fetch` (with the access token, for your own API
only) are the actions.

## The button

`<EAuthButton>` is registered by the plugin. It draws EAuth's own button
(`button.js` from the issuer, loaded once) in the page's language and
signs in through the plugin's client:

```vue
<EAuthButton text="signup" theme="dark" shape="pill" size="medium" />
```

Props: `text` (`signin`, `signup`, `continue`), `theme` (`light`, `dark`,
`neutral`), `shape` (`rect`, `pill`), `size` (`large`, `medium`,
`small`), `variant` (`standard`, `icon`), `width` (200 to 400), `locale`,
`oneTap` to offer the signed-in EAuth account right away (the browser's
FedCM dialog, or EAuth's One Tap window), and for the sign-in
`loginHint`, `organization`, `returnTo`, `maxAge`.
Allow the issuer in `script-src`.

## License

MIT
