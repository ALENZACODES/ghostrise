// One build label for the whole game. Change it on every deploy.
// The game and board register a service worker that imports this label and caches one build.
// An update waits for the active pages to close. The booth title shows the label for staff.
export const BUILD = '2026.12.14-4';
