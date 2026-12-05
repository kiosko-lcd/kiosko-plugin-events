/** The plugin's version, as package.json says (plugin.test.ts checks they agree), and how it names itself to the services it asks. */
export const VERSION = '0.1.2';
/** createHttp adds Kiosko and its site (https://kioskolcd.dev) after this; never anything about the person. */
export const AGENT = `kiosko-plugin-events/${VERSION}`;
/** The same, whole, for the pictures (downloaded with `fetch`). */
export const USER_AGENT = `${AGENT} Kiosko (+https://kioskolcd.dev)`;
