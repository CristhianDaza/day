export const accents = {
  violet: 'Violeta',
  blue: 'Azul',
  teal: 'Jade',
  rose: 'Rosa',
  amber: 'Ámbar',
};
type Accent = keyof typeof accents;
export const defaultAppearance = {
  name: 'Cris Daza',
  theme: 'dark',
  accent: 'violet' as Accent,
  compact: false,
  collapsed: false,
};
