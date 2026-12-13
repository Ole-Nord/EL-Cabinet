// Public app configuration. Nothing here is secret (A3): an OAuth Client ID is
// public by design; access is limited by the authorized origins in Google Cloud.

/** OAuth 2.0 Client ID (Web application) from Google Cloud Console. Empty = Drive off. */
const DEFAULT_GOOGLE_CLIENT_ID = '640903200284-eqmhh3vrfd347gvt3rl1m3d30cqt3104.apps.googleusercontent.com';

export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID;
