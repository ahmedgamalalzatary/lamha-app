import type { ViewStyle } from 'react-native';

// The lamha demo's design tokens (contract §6, `apps/demo/src/app/globals.css`), with the owner's
// own orange (وصّل's logo, 2026-12-07) in the pen role. Every colour in the app is here, and each has one
// job: a fill (`primary`), text on a page or card (`primaryText`), or text on a strong fill (`onColor`).

/** Light mode, the default. */
const light = {
  /** lamha's "pen" as a fill: buttons, chosen chips, orange cards. */
  primary: '#D04702',
  /** Pen on a page or card: icons, chosen borders, the active tab. */
  primaryIcon: '#D04702',
  /** Pen words: links, prices to act on. */
  primaryText: '#D04702',
  /** The stronger pen words: a store's order states, an admin chat's order. */
  primaryTextStrong: '#A63902',
  /** White words and icons on a strong fill (pen, red, green, a photo's shade); the knobs and dots on them. */
  onColor: '#FFFFFF',
  /** The soft note on the orange wallet card. */
  onColorSoft: '#FEF2D7',
  /** Small words on pen (a message's time, the help card's note) and the error toast's icon. */
  onPrimarySoft: '#FADCCB',
  /** The tile behind the logo on the orange sign-in band. */
  logoTile: '#FFFFFF',
  primary700: '#A63902',
  primary900: '#802C01',
  primary400: '#DE7440',
  primary100: '#FADCCB',
  primary50: '#FDF0E8',
  /** The lighter end of the home header. */
  headerTo: '#DB6226',
  /** A white page (the account, a store's products). White cards on a page are `sheet`. */
  bg: '#FFFFFF',
  /** lamha's paper: the page behind white sheets and cards. */
  paper: '#F5F5F5',
  /** lamha's desk cream: the "اطلب من جديد" band. */
  desk: '#F4EDE3',
  /** lamha's sheet: white cards, receipts, sheets. */
  sheet: '#FFFFFF',
  surface: '#F9FAFB',
  input: '#F2F3F7',
  /** Words and icons. */
  ink: '#262626',
  /** Ink as a fill under white words: the toast, the points card, dark buttons, chips and tags. */
  inkFill: '#262626',
  /** Grey words and lines on the ink card. */
  onInkSoft: '#BFBFBF',
  onInkLine: '#6B6B6B',
  /** A big button that can't be pressed yet, under white words. */
  disabledFill: '#6B6B6B',
  ink2: '#6B6B6B',
  /** lamha's rule: hairlines, borders, perforations. */
  line: '#E5E5E5',
  /** The dotted leader between a receipt label and its amount. */
  leader: '#BFBFBF',
  /** lamha's stamp green: done, free, delivered. */
  success: '#05A437',
  successText: '#05A437',
  successTextStrong: '#037A29',
  success50: '#EBF4E5',
  /** lamha's void red: errors, cancelled, delete. */
  danger: '#C01B21',
  dangerText: '#C01B21',
  /** The store page's info row values: "30 دقيقة", "توصيلتي". */
  info: '#1E5BD8',
  /** The selected sub-category's ring. */
  chosenRing: '#141414',
  backdrop: 'rgba(0,0,0,0.45)',
  /** Over a closed store's picture where the greyscale filter is missing (iOS), and behind "مغلق". */
  closedShade: 'rgba(40,40,40,0.55)',
  /** The dark pills over a store cover: "يفتح الساعة 11:00 ص". */
  pillDark: 'rgba(0,0,0,0.75)',
  /** See-through white on orange cards and the home header: icon tiles, tracks, ghost buttons. */
  glass: 'rgba(255,255,255,0.22)',
  /** The see-through white ring round a home section's picture. */
  glassRing: 'rgba(255,255,255,0.4)',
  /** Pale red tiles: deductions, sign-out, a blocked delivery man, a disabled account. */
  danger50: '#FAEBE9',
  /** Rating stars in store lists and headers. */
  star: '#EAA407',
  /** The lime of counts and stickers, and the star's fill. */
  marker: '#CFFF00',
  /** The highlighter stroke behind totals. */
  markerStroke: '#CFFF00',
  /** Words on `marker` and `lime`. */
  onMarker: '#262626',
  /** The soft promo tag on store rows. */
  markerSoft: '#FEF2D7',
  onMarkerSoft: '#411517',
  /** The dark cocoa of the coupon tile. */
  cocoa: '#411517',
  /** The lighter end of the coupon tile's cocoa gradient. */
  cocoa700: '#6B2A22',
  /** The darker end of the delivery tile's green gradient. */
  success700: '#037A29',
  /** The pale blue tile behind the phone (تواصل معنا). */
  blue50: '#E6EEFC',
  /** الإشعارات' empty state. */
  violet: '#4F46B8',
  violet50: '#EEEDFB',
  /** Input and locked-field borders. */
  fieldBorder: '#E9EAEE',
  /** Dark chips and the map tip. */
  navy: '#1D2333',
  /** Underlined fields and the OTP boxes' focus ring. */
  lineStrong: '#9E9E9E',
  /** The store page's offer cards: their edge and ticket cut-outs (owner's reference, image 49). */
  ticketLine: '#D4D4D4',
  /** The lime "خصم 30 ج.م على منتجات" badge and the "وفر 5.0 ج.م" tag (§8.4, §8.10). */
  lime: '#DDF94C',
  /** The voucher badge and the قسائمي copy button: cream with a gold edge and gold text. */
  voucher50: '#FFF7E6',
  voucherLine: '#F2D79B',
  gold: '#A97A08',
  /** The "قسيمة" pill. */
  voucherPill: '#6B3FD8',
  /** Every drop shadow; see `shadows` for the shared presets. */
  shadow: '#000',
  /** The softer ink shadow of lamha's sheets, bars and receipts. */
  shadowInk: '#262626',
  /** Grey labels and icons on the profile page's sections and the unselected gender. */
  ink3: '#767675',
  /** The value inside a locked field. */
  lockedText: '#55575E',
  /** A locked field's grey fill. */
  locked: '#EEEFF3',
  /** The default avatar's light-blue circle. */
  avatar: '#97BBE2',
  /** The square back button's edge and the phone field's boxes. */
  boxBorder: '#E3E4E8',
  /** The OTP boxes' resting border. */
  otpBorder: '#BDBDBD',
  /** The round "clear" button inside a text field. */
  clearButton: '#B5B7BD',
  /** The phone-change sheet's input fill. */
  sheetInput: '#F4F6FA',
  /** The invite-code box on sign-up. */
  inviteTint: '#FFF9F3',
  /** The dark wash over a store's cover. */
  coverShade: 'rgba(0,0,0,0.25)',
  /** Dark mode's shade over a home section's own colour (light draws none). */
  bandShade: 'rgba(22,17,13,0)',
  /** The top of the store cover's fade (lamha's from-black/10). */
  coverFade: 'rgba(0,0,0,0.1)',
  /** An unselected rating star; `starOff` is the paler one of the rating page and the reviews. */
  starEmpty: '#D6D6D6',
  starOff: '#E5E5E5',
  /** The track of the two- and three-way tabs, and its chosen chip. */
  segment: '#FDF0E8',
  segmentOn: '#FFFFFF',
  segmentGrey: '#F5F5F5',
  /** The skeleton's moving highlight. */
  shimmer: 'rgba(255,255,255,0.6)',
  /** White at zero opacity: the start of a fade to white (plain 'transparent' fades through grey). */
  bgClear: 'rgba(255,255,255,0)',
  /** The paper at zero opacity: the phone step's picture wall fades from it into the paper. */
  paperClear: 'rgba(245,245,245,0)',
};

export type Colors = typeof light;

/**
 * Dark mode (owner's screenshot, 2026-12-18): a warm brown-black page, brown cards with a thin edge,
 * cream words. What it leaves out is the same in both modes (strong fills, words on them, photos' shades).
 */
const dark: Colors = {
  ...light,
  primaryIcon: '#FF4306',
  primaryText: '#FF9269',
  primaryTextStrong: '#FFA583',
  primary100: '#522415',
  primary50: '#3C2118',
  bg: '#16110D',
  paper: '#16110D',
  paperClear: 'rgba(22,17,13,0)',
  desk: '#1E1712',
  sheet: '#241B16',
  surface: '#1C1511',
  input: '#2E241E',
  ink: '#FFFBF6',
  inkFill: '#43352D',
  onInkSoft: '#C5BAB4',
  onInkLine: '#6E5F56',
  disabledFill: '#5A4C44',
  ink2: '#C5BAB4',
  ink3: '#A99D96',
  line: '#372E29',
  leader: '#6E5F56',
  successText: '#4CC46F',
  successTextStrong: '#6AD48A',
  success50: '#18301D',
  dangerText: '#FF7F78',
  danger50: '#421C19',
  info: '#8CB0FF',
  blue50: '#1F2B45',
  chosenRing: '#FFFBF6',
  backdrop: 'rgba(0,0,0,0.65)',
  star: '#F5B52E',
  markerStroke: 'rgba(207,255,0,0.28)',
  markerSoft: '#3D2F12',
  onMarkerSoft: '#F6CF7C',
  violet: '#ACA6FF',
  violet50: '#2A2650',
  fieldBorder: '#453A33',
  lineStrong: '#9E8F86',
  ticketLine: '#54473F',
  voucher50: '#33270F',
  voucherLine: '#6B5420',
  gold: '#E3B341',
  shadowInk: '#000',
  lockedText: '#C5BAB4',
  locked: '#2E241E',
  boxBorder: '#453A33',
  otpBorder: '#6E5F56',
  clearButton: '#6E5F56',
  sheetInput: '#2E241E',
  inviteTint: '#2C1D15',
  starEmpty: '#6E5F56',
  starOff: '#6E5F56',
  segment: '#2E241E',
  segmentOn: '#522415',
  segmentGrey: '#2E241E',
  shimmer: 'rgba(255,255,255,0.08)',
  bandShade: 'rgba(22,17,13,0.68)',
};

/** Noto Sans Arabic weights (lamha's font; it covers Latin and digits too), loaded in the root layout. */
export const fonts = {
  regular: 'NotoSansArabic_400Regular',
  medium: 'NotoSansArabic_500Medium',
  semibold: 'NotoSansArabic_600SemiBold',
  bold: 'NotoSansArabic_700Bold',
} as const;

/** lamha's sizes (contract §6.2): top bar 17, section 18, card title 16, body 14, caption 12.5. */
export const fontSizes = {
  screenTitle: 24,
  sectionTitle: 18,
  topBar: 17,
  listTitle: 16,
  body: 14,
  caption: 12.5,
} as const;

/** `xl`: the big orange cards (wallet, points, invite) and the outline dialog. */
export const radius = { sm: 8, md: 12, card: 14, lg: 16, sheet: 22, xl: 24, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Square boxes for icons: header slots, round buttons, icon tiles. A circle's radius is `size / 2`. */
export const sizes = { icon: 40, iconLg: 44, touch: 48 } as const;

/** Every drop shadow. */
const makeShadows = (colors: Colors) => ({
  /** Lifted white cards: driver and partner order cards. */
  card: { shadowColor: colors.shadow, shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  /** The wide soft glow under the welcome sheet and the empty store card. */
  soft: { shadowColor: colors.shadow, shadowOpacity: 0.06, shadowRadius: 24, elevation: 3 },
  /** lamha's sheet shadow: white cards on paper. */
  sheet: { shadowColor: colors.shadowInk, shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  /** lamha's lift: floating bars and the cart button. */
  lift: { shadowColor: colors.shadowInk, shadowOpacity: 0.22, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  /** Under a receipt (lamha's receipt-shadow). */
  receipt: { shadowColor: colors.shadowInk, shadowOpacity: 0.12, shadowRadius: 9, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  /** The round buttons and the banner over the map. */
  map: { shadowColor: colors.shadow, shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  /** The round "+" on a product's picture. */
  addButton: { shadowColor: colors.shadow, shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  /** The search box of a store's search page. */
  searchBox: { shadowColor: colors.shadow, shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  /** The small menu under تقديم شكوى. */
  menu: { shadowColor: colors.shadow, shadowOpacity: 0.15, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
});

/** The colours of the parts that come in several looks, by look. */
/**
 * وصّلها's city map and its surprise bag: an illustration, the same in light and dark (like a photo),
 * taken from the demo the client approved (2026-12-19).
 */
const GAME_MAP = {
  ground: '#45434A',
  street: '#8D8A94',
  rim: '#2C2B30',
  route: '#FF7A2F',
  routeEdge: '#802C01',
  tree: { lawn: '#5F9B4C', leaf: '#2F6F37', light: '#4F9450' },
  houses: [
    ['#E9C08A', '#F6D9AE'],
    ['#D98E63', '#ECAB83'],
    ['#EFE3CF', '#FFF6E6'],
    ['#C9A27E', '#DFBD9B'],
  ] as const,
  pin: '#FFFFFF',
  ink: '#262626',
  store: { awning: '#D04702', wall: '#FADCCB', door: '#802C01' },
  home: { open: '#B9ECC8', wall: '#F6D9AE', door: '#05803A', doorOpen: '#FFF3B0' },
  rider: { bag: '#FF7A2F', skin: '#FADCCB' },
  bag: { paper: '#D9A066', side: '#B87F48', handle: '#7A4A22', badge: '#D04702', shadow: '#000000' },
} as const;

const makeTones = (colors: Colors) => ({
  /** `soft` is the old name of `secondary`. */
  button: {
    primary: { bg: colors.primary, fg: colors.onColor },
    secondary: { bg: colors.primary100, fg: colors.primaryText },
    soft: { bg: colors.primary100, fg: colors.primaryText },
    ghost: { bg: 'transparent', fg: colors.primaryText },
    danger: { bg: colors.danger50, fg: colors.dangerText },
    ink: { bg: colors.inkFill, fg: colors.onColor },
    outline: { bg: colors.sheet, fg: colors.ink },
  },
  topBar: { paper: colors.paper, pen: colors.primary, clear: 'transparent' },
  stamp: { success: colors.successText, danger: colors.dangerText, primary: colors.primaryIcon, ink: colors.ink },
  receipt: { ink: colors.ink, success: colors.successText, danger: colors.dangerText, muted: colors.ink3 },
  dialog: {
    danger: { action: colors.danger, cancel: colors.primaryText },
    primary: { action: colors.primary, cancel: colors.dangerText },
  },
  /** Gradients, from the start corner. */
  offerTile: {
    discounts: [colors.primary, colors.primary700] as const,
    coupons: [colors.cocoa, colors.cocoa700] as const,
    delivery: [colors.success, colors.success700] as const,
  },
  inviteCard: [colors.primary, colors.primary900] as const,
  game: GAME_MAP,
  homeHeader: [colors.primary, colors.headerTo] as const,
  coverShade: [colors.coverFade, colors.coverShade, colors.pillDark] as const,
});

/** Google's map in dark mode: warm brown land, lighter roads, deep blue water. Light keeps Google's own look. */
const makeMapStyle = (colors: Colors) => [
  { elementType: 'geometry', stylers: [{ color: '#2A211C' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: colors.ink2 }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: colors.bg }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#6E5F56' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#32281F' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1F2B1E' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#4A3D35' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#6B5546' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#372E29' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#152430' }] },
];

export interface Theme {
  dark: boolean;
  colors: Colors;
  shadows: Record<keyof ReturnType<typeof makeShadows>, ViewStyle>;
  tones: ReturnType<typeof makeTones>;
  mapStyle: ReturnType<typeof makeMapStyle>;
}

/** A shadow can't be seen on a dark page: cards get a thin edge there, drawn outside so nothing moves. */
const EDGE: ViewStyle = { boxShadow: '0 0 0 1px #342D27' };

/** Both modes. Screens take the current one from `theme-mode.ts`, so it changes while the app is open. */
export const themes: Record<'light' | 'dark', Theme> = {
  light: { dark: false, colors: light, shadows: makeShadows(light), tones: makeTones(light), mapStyle: [] },
  dark: { dark: true, colors: dark, shadows: { ...makeShadows(dark), sheet: EDGE, card: EDGE, soft: EDGE }, tones: makeTones(dark), mapStyle: makeMapStyle(dark) },
};
