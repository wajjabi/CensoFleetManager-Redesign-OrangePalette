// Colour roles from the website palette. Class strings are written out in full so Tailwind can see them.

// Each category group has its own colour, used for icon tiles and coloured cards.
export const groupTone = {
  fines: {bg: 'bg-red-bright', fg: 'text-white'},
  legal: {bg: 'bg-blue', fg: 'text-ink'},
  payments: {bg: 'bg-purple', fg: 'text-white'},
  upkeep: {bg: 'bg-green', fg: 'text-ink'},
  other: {bg: 'bg-yellow', fg: 'text-ink'},
};
export const toneOfGroup = group => groupTone[group] || groupTone.other;

// Status (urgency) shown as pills.
export const pillFor = tone => tone === 'urgent' ? 'pill-urgent' : tone === 'soon' ? 'pill-soon' : tone === 'done' ? 'pill-done' : tone === 'info' ? 'pill-info' : 'pill-muted';

// Band backgrounds for page headers. Only light colours, so ink text and the status bar stay readable.
export const bandTone = {
  orange: 'bg-orange',
  yellow: 'bg-yellow',
  blue: 'bg-blue',
  green: 'bg-green',
  cream: 'bg-cream',
};
