/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public PostHog project key of THIS site's own project. Unset = no analytics. */
  readonly VITE_POSTHOG_KEY?: string;
  /** Where events are sent. Defaults to /olay, which vercel.json forwards to PostHog EU. */
  readonly VITE_POSTHOG_HOST?: string;
  /** Production hostname. When set, only it and OWN_HOST (config.ts) count, not previews. */
  readonly VITE_ANALYTICS_HOST?: string;
  /** Address visitors should see and share, when the site is shown inside a page of another site. */
  readonly VITE_PUBLIC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
