// One build label for the whole game. Change it on every deploy.
// The game and board register a service worker that imports this label and caches one build.
// An update waits for the active pages to close. The booth title shows the label for staff.
export const BUILD = '2026.12.14-9';

// Public address of the hosted game. Take-home codes and the board's warm-up code point here, so
// a phone can open the link while the booth itself stays offline. Change it if you host a copy.
export const HOME = 'https://alenza.dev/ghostrise/';
