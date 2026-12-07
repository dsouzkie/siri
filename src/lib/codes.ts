// Shared short event codes used by client, Worker, and admin decoder.
export const EC = {
  // Lifecycle
  OPEN: 'so',
  RESUME: 'sr',
  HIDE: 'th',
  SHOW: 'ts',
  CLOSE: 'sc',

  // Navigation
  ENTER: 'se',
  EXIT: 'sx',
  ACTIVE: 'sa',
  MENU: 'mo',
  REPLAY: 'rp',

  // Audio
  AUDIO_START: 'au',
  MUTE: 'mu',
  DUCK: 'ad',

  // Balloons
  BALLOON_POP: 'bp',
  BALLOON_FIVE: 'b5',
  BALLOON_SKIP: 'bk',

  // Cake
  MIC_PERM: 'mp',
  BLOW_MODE: 'bm',
  BLOW_TRY: 'ba',
  BLOW_OUT: 'bo',
  CAKE_CUT: 'cc',

  // Timeline
  PHOTO_OPEN: 'to',
  PHOTO_CLOSE: 'tc',
  SCROLL_DEPTH: 'tp',
  ENTRY_VIEW: 'te',

  // Jokes
  JOKE_START: 'js',
  JOKE_PROG: 'jp',
  JOKE_REVEAL: 'jr',

  // Letter
  LETTER_PLAY: 'lp',
  LETTER_PAUSE: 'lz',
  LETTER_SPEED: 'ls',
  LETTER_SKIP: 'le',
  LETTER_REPLAY: 'lr',
  LETTER_DONE: 'ld',

  // 21 List & Gift Box
  LIST_21: 't21',
  FERRERO_OPEN: 'frb',

  // Video
  VID_PLAY: 'v1',
  VID_PAUSE: 'v2',
  VID_SEEK: 'v3',
  VID_END: 'v4',
  VID_BUF: 'v5',
  VID_FS: 'v6',
  VID_VOL: 'v7',
  VID_SPEED: 'v8',
  VID_ERR: 'v9',
  VID_SRC: 'vq',
  VID_COV: 'vw',

  // Wishes
  WISH_OPEN: 'wo',
  WISH_TYPE: 'wt',
  WISH_SENT: 'ws',

  // Stars
  STAR_OPEN: 'go',
  STAR_HOVER: 'gh',

  // Coupons
  COUPON_VIEW: 'co',
  COUPON_REDEEM: 'cr',

  // Game
  GAME_START: 'gs',
  GAME_END: 'ge',
  GAME_HEART: 'gh2',

  // Finale
  FINALE_REACH: 'fr',
  FINALE_REPLAY: 'fa',
  FINALE_GAME: 'fg',
  FINALE_LETTER: 'fl',
  FINALE_CALL: 'fc',

  // Detailed interaction & replay capture
  BTN_CLICK: 'bc',
  PTR_BATCH: 'pm',
  VID_INTRO_START: 'vi',
  FERRERO_EAT: 'fe',
  INTRO_ANS: 'ia',

  // Caught client error
  ERR: 'er',
} as const;

export type EventCode = (typeof EC)[keyof typeof EC];

export const VALID_EVENT_CODES = new Set<string>(Object.values(EC));
