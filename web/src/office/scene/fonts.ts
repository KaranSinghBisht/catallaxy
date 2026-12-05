import plexMono500 from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff?url";
import plexSans500 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff?url";
import plexSans600 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff?url";

/**
 * The fonts of the 3D signs: the dashboard's own IBM Plex, served from this site (troika can't read woff2).
 * Without a font troika would fetch one from a CDN, so every <Text> in the scene names one of these, and
 * its string goes through ./text.ts first.
 */
export const FONTS = {
  mono: plexMono500,
  sans: plexSans500,
  sansBold: plexSans600,
} as const;
