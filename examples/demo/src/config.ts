export const DEFAULT_APP_ID = '1154c350-e715-4b71-a58b-1b84b6745baa';

/**
 * Gates the JWT UI from the shared demo spec. The React Native SDK doesn't expose any JWT
 * API yet, so nothing reads it; it is here so the flag works once those APIs land.
 */
export const SHOW_JWT = process.env.EXPO_PUBLIC_SHOW_JWT?.trim() === 'true';
