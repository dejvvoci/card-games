/**
 * Tekstet e Pokerit online (anglisht, si tavolina). Termat e pokerit vijnë nga `state/poker-terms`;
 * këtu vetëm pjesa tjetër: menutë e miqve, dhoma e pritjes, lidhja dhe gabimet e serverit.
 */
import { TERMS, formatChips } from '../state/poker-terms';
import { ClosedCause, ConnectionState, TableSettings } from './online-types';

export const ONLINE_TEXT = {
  // hyrja
  playVsBots: 'Play vs Bots',
  playVsBotsHint: 'Practice against computer players.',
  playWithFriends: 'Play with Friends',
  playWithFriendsHint: 'A private table with an invite link. Virtual chips only.',
  createTable: 'Create Table',
  joinTable: 'Join Table',
  loginToCreate: 'Log in to create a table. Friends can join with the link, no account needed.',
  back: 'Back',
  yourTables: 'Your tables',
  rejoin: 'Rejoin',

  // krijimi
  startingStack: `Starting ${TERMS.stack}`,
  maxPlayers: 'Players (max)',
  turnTimer: 'Turn timer (seconds)',
  timeBank: `${TERMS.timeBank} (seconds)`,
  blindsUpEvery: `${TERMS.blindsUp} every (hands, 0 = never)`,
  creating: 'Creating…',
  virtualOnly: 'Virtual chips only. No real money.',

  // hyrja në tavolinë
  tableCode: 'Table code',
  tableCodePlaceholder: 'Enter the code',
  lookUp: 'Look up table',
  lookingUp: 'Looking…',
  nickname: 'Nickname',
  joinAs: (name: string) => `Join as ${name}`,
  joinAsGuest: 'Join as guest',
  joining: 'Joining…',
  tableFull: 'This table is full.',
  tableStarted: 'This game has already started.',
  seatedNow: (seated: number, max: number) => `${seated} of ${max} seats taken`,
  atTheTable: 'At the table',

  // dhoma e pritjes
  waitingRoom: 'Waiting Room',
  copyInviteLink: 'Copy Invite Link',
  linkCopied: 'Link copied',
  shareFailed: 'Could not copy the link. Select it and copy it by hand.',
  inviteLinkLabel: 'Invite link',
  host: 'Host',
  ready: 'Ready',
  notReady: 'Not ready',
  imReady: 'I’m Ready',
  imNotReady: 'Not Ready',
  emptySeat: 'Empty seat',
  sitHere: 'Sit here',
  offline: 'Offline',
  startGame: 'Start Game',
  starting: 'Starting…',
  needTwo: 'At least 2 players are needed to start.',
  waitingForReady: 'Everyone has to be connected and ready.',
  waitingForHost: 'Waiting for the host to start the game…',
  readyCount: (ready: number, total: number) => `${ready} of ${total} ready`,
  leaveTable: 'Leave Table',
  confirmLeaveLobby: 'Leave this table?',
  confirmLeaveGame: 'Leave the game? Your chips will be removed from the table.',
  confirmLeave: 'Yes, leave',
  stay: 'Stay',

  // loja
  waitingFor: (name: string) => `Waiting for ${name}…`,
  sendingAction: 'Waiting for the server…',
  sittingOutBanner: 'You are Sitting Out. You are auto-folded until you come back.',
  imBack: 'I’m Back',
  left: 'Left',
  nextHandIn: (seconds: number) => `Next hand in ${seconds}`,
  showCards: TERMS.show,
  winnerIs: (name: string) => `${name} wins the game!`,
  waitingRematch: 'Waiting for the host to start a rematch…',
  rematch: 'Rematch',
  blindsUpAfter: (hand: number) => `${TERMS.blindsUp} after hand ${hand}`,
  secondsLeft: (seconds: number) => `${seconds} seconds left`,

  // lidhja
  connection: {
    connecting: 'Connecting…',
    connected: 'Connected',
    reconnecting: 'Reconnecting…',
    disconnected: 'Disconnected',
  } satisfies Record<ConnectionState, string>,
  retryNow: 'Retry now',

  // mbyllja
  closedTitle: 'You are no longer at this table',
  backToMenu: 'Back to Poker',
  useHere: 'Use here',
} as const;

/** Pse u mbyll tavolina për mua */
export const CLOSED_TEXT: Record<ClosedCause, string> = {
  left: 'You left the table.',
  replaced: 'Your seat was opened on another device or tab. Only one connection can use a seat.',
  expired: 'The table closed after being inactive for too long.',
  empty: 'Everyone left, so the table was closed.',
  error: 'The table was closed because of a server error.',
  rejected:
    'This table is no longer available. The server may have restarted or the table has closed.',
};

/** Përmbledhja e cilësimeve për dhomën e pritjes: një rresht për çdo fushë */
export function settingsRows(s: TableSettings): { label: string; value: string }[] {
  return [
    { label: ONLINE_TEXT.startingStack, value: formatChips(s.startingStack) },
    { label: TERMS.blinds, value: `${formatChips(s.smallBlind)} / ${formatChips(s.bigBlind)}` },
    { label: 'Players (max)', value: String(s.maxPlayers) },
    { label: 'Turn timer', value: `${s.turnSeconds}s` },
    { label: TERMS.timeBank, value: s.timeBankSeconds ? `${s.timeBankSeconds}s` : 'Off' },
    {
      label: TERMS.blindsUp,
      value: s.blindsUpEveryHands ? `Every ${s.blindsUpEveryHands} hands` : 'Never',
    },
  ];
}
