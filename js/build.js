// One build label for the whole game. Change it on every deploy.
// game.js registers the service worker as sw.js?v=BUILD, so a new label gives every browser a new
// offline cache; the label is also shown on the title screen in booth mode so staff can read off
// which build a machine is running.
export const BUILD = '2026.12.14-3';
