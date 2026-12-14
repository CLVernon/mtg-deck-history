/**
 * Design tokens. Chart hues follow a single accent (magnitude) plus reserved
 * status colors for win / loss / draw. Dark values are stepped for the dark
 * surface rather than flipped.
 */
const light = {
  background: '#f4f5f7',
  card: '#ffffff',
  cardMuted: '#f0f2f5',
  text: '#191919',
  textSecondary: '#666666',
  border: '#e2e4e8',
  tint: '#257de0',
  tintSoft: '#dbe9fb',
  onTint: '#ffffff',
  track: '#e3ebf6',
  good: '#008a17',
  goodSoft: '#dff3e3',
  bad: '#ec4647',
  badSoft: '#fde3e3',
  neutral: '#8a8f99',
  neutralSoft: '#e9ebef',
  warning: '#f2a600',
  tabIconDefault: '#9a9fa8',
  tabIconSelected: '#257de0',
  /** Card shadow; a soft lift on light surfaces, next to nothing on dark. */
  shadow: '0 1px 2px rgba(16, 24, 40, 0.05), 0 6px 18px rgba(16, 24, 40, 0.05)',
  rail: '#ffffff',
};

const dark: typeof light = {
  background: '#0f1115',
  card: '#191c22',
  cardMuted: '#20242c',
  text: '#efefef',
  textSecondary: '#9c9c9c',
  border: '#2a2e36',
  tint: '#338ced',
  tintSoft: '#1b2f4a',
  onTint: '#ffffff',
  track: '#242e3d',
  good: '#0aac23',
  goodSoft: '#153a1c',
  bad: '#eb6263',
  badSoft: '#3f1f20',
  neutral: '#8a8f99',
  neutralSoft: '#2a2e36',
  warning: '#d28e05',
  tabIconDefault: '#6f7580',
  tabIconSelected: '#338ced',
  shadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
  rail: '#14171c',
};

export type ThemeColors = typeof light;

export default { light, dark };
