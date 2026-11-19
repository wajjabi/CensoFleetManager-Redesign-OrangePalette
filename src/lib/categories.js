import {
  BadgeCheck, Banknote, Building2, Bus, CalendarClock, CircleDot, CircleParking, ClipboardCheck, CreditCard, Disc3,
  Droplet, Gauge, Landmark, Leaf, LifeBuoy, Milestone, ShieldCheck, Sparkles, Ticket, TriangleAlert, Wrench,
} from 'lucide-react';

// Everything Fleet tracks for a car. To track something new, add one entry here.
// repeat: default interval in months (0 = one-off). action: label for the "done" button.
// bookable: can be booked in with a garage from the app.
export const groups = [
  {id: 'fines', label: 'Tickets & charges'},
  {id: 'legal', label: 'Legal & renewals'},
  {id: 'payments', label: 'Payments'},
  {id: 'upkeep', label: 'Servicing & upkeep'},
  {id: 'other', label: 'Other'},
];

export const categories = [
  {id: 'Parking notice', label: 'Parking ticket', group: 'fines', icon: Ticket, action: 'Mark handled', notice: true},
  {id: 'Speeding notice', label: 'Speeding notice', group: 'fines', icon: Gauge, action: 'Mark handled', notice: true},
  {id: 'Bus lane notice', label: 'Bus lane or traffic PCN', group: 'fines', icon: Bus, action: 'Mark handled', notice: true},
  {id: 'Congestion charge', label: 'Congestion charge', group: 'fines', icon: Building2, action: 'Mark paid', amount: true},
  {id: 'Clean air zone', label: 'ULEZ or Clean Air Zone', group: 'fines', icon: Leaf, action: 'Mark paid', amount: true},
  {id: 'Toll', label: 'Toll or Dart Charge', group: 'fines', icon: Milestone, action: 'Mark paid', amount: true},

  {id: 'MOT', label: 'MOT', group: 'legal', icon: ClipboardCheck, repeat: 12, action: 'Mark passed', bookable: true},
  {id: 'Road tax', label: 'Road tax', group: 'legal', icon: Landmark, repeat: 12, action: 'Mark renewed', amount: true},
  {id: 'Insurance renewal', label: 'Insurance renewal', group: 'legal', icon: ShieldCheck, repeat: 12, action: 'Mark renewed', amount: true},
  {id: 'Parking permit', label: 'Parking permit', group: 'legal', icon: CircleParking, repeat: 12, action: 'Mark renewed', amount: true},
  {id: 'Breakdown cover', label: 'Breakdown cover', group: 'legal', icon: LifeBuoy, repeat: 12, action: 'Mark renewed', amount: true},
  {id: 'Warranty', label: 'Warranty', group: 'legal', icon: BadgeCheck, action: 'Mark ended'},

  {id: 'Finance payment', label: 'Finance payment', group: 'payments', icon: Banknote, repeat: 1, action: 'Mark paid', amount: true},
  {id: 'Insurance payment', label: 'Insurance payment', group: 'payments', icon: ShieldCheck, repeat: 1, action: 'Mark paid', amount: true},
  {id: 'Lease payment', label: 'Lease payment', group: 'payments', icon: CreditCard, repeat: 1, action: 'Mark paid', amount: true},

  {id: 'Service', label: 'Service', group: 'upkeep', icon: Wrench, repeat: 12, action: 'Mark done', amount: true, bookable: true},
  {id: 'Oil change', label: 'Oil change', group: 'upkeep', icon: Droplet, repeat: 12, action: 'Mark done', amount: true, bookable: true},
  {id: 'Tyre change', label: 'Tyre change', group: 'upkeep', icon: CircleDot, repeat: 0, action: 'Mark done', amount: true, bookable: true},
  {id: 'Brakes', label: 'Brake check', group: 'upkeep', icon: Disc3, repeat: 12, action: 'Mark done', amount: true, bookable: true},
  {id: 'Car wash', label: 'Car wash', group: 'upkeep', icon: Sparkles, repeat: 1, action: 'Mark done', amount: true, bookable: true},
  {id: 'Recall', label: 'Recall or advisory', group: 'upkeep', icon: TriangleAlert, action: 'Mark fixed', bookable: true},

  {id: 'Other', label: 'Something else', group: 'other', icon: CalendarClock, action: 'Mark done', amount: true, custom: true},
];

const byId = Object.fromEntries(categories.map(item => [item.id, item]));
export const categoryOf = id => byId[id] || {...byId.Other, id, label: id};
export const bookable = categories.filter(item => item.bookable);
export const isNotice = item => Boolean(categoryOf(item.category).notice);
export const itemTitle = item => (categoryOf(item.category).custom && item.title) || item.title || categoryOf(item.category).label;

export const repeatOptions = [
  {value: 0, label: 'Doesn’t repeat'},
  {value: 1, label: 'Every month'},
  {value: 3, label: 'Every 3 months'},
  {value: 6, label: 'Every 6 months'},
  {value: 12, label: 'Every year'},
  {value: 24, label: 'Every 2 years'},
];
export const repeatLabel = months => repeatOptions.find(option => option.value === months)?.label || `Every ${months} months`;

export const documentTypes = [
  'V5C logbook', 'Insurance certificate', 'MOT certificate', 'Service history', 'Parking permit',
  'Finance agreement', 'Driving licence', 'Warranty', 'Receipt', 'Ticket or notice', 'Tyre photo', 'Other',
];
