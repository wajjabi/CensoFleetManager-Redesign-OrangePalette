import {useState} from 'react';
import {Banknote, CalendarCheck, ChevronRight, CircleDot, ClipboardCheck, Landmark, Plus, ShieldCheck, Wrench} from 'lucide-react';
import {Plate} from '@/components/parts';
import {activeItems, monthlyTotal, toneFor} from '@/car';
import {Wordmark} from '@/flow';
import {categoryOf, itemTitle} from '@/lib/categories';
import {bookingTitle, openBookings, statusLabel} from '@/lib/bookings';
import {daysUntil, displayDate, formatMoney} from '@/lib/store';
import {setupProgress} from '@/setup';
import {cn} from '@/lib/utils';

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

// Short countdown for the tiles: "12 days", "Today", "3 days late".
const countdown = due => {
  const days = daysUntil(due);
  if (days === null) return '';
  if (days < 0) return `${-days}d overdue`;
  if (days === 0) return 'Today';
  if (days < 60) return `${days} days`;
  return displayDate(due).replace(/^\d+ /, '');
};

const toneText = tone => tone === 'urgent' ? 'text-destructive' : tone === 'soon' ? 'text-amber-300' : 'text-foreground';

// Cells are sized by importance: hero (full width), medium (half), small (third).
function Cell({size, icon: Icon, label, title, value, meta, action, tone, muted, onClick}) {
  const hero = size === 'hero';
  const medium = size === 'medium';
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex min-w-0 cursor-pointer flex-col items-start overflow-hidden rounded-2xl border bg-card text-left transition-colors duration-200 hover:bg-white/[0.03] focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none active:bg-white/[0.05]',
        hero ? 'col-span-6 gap-3 p-4' : medium ? 'col-span-3 gap-2.5 p-3.5' : 'col-span-2 gap-1.5 px-3 py-2.5',
        tone === 'urgent' ? 'border-destructive/40' : tone === 'soon' && hero ? 'border-amber-400/30' : 'border-border',
        hero && tone === 'urgent' && 'bg-gradient-to-br from-destructive/[0.12] to-card',
        hero && tone === 'soon' && 'bg-gradient-to-br from-amber-400/[0.08] to-card',
      )}
    >
      <span className="flex w-full min-w-0 items-center gap-2">
        <span className={cn(
          'flex shrink-0 items-center justify-center rounded-full bg-secondary',
          hero ? 'size-10' : medium ? 'size-9' : 'size-7',
          tone === 'urgent' && 'bg-destructive/15 text-destructive',
          tone === 'soon' && 'bg-amber-400/15 text-amber-300',
        )}>
          <Icon className={hero ? 'size-5' : medium ? 'size-4' : 'size-3.5'} aria-hidden="true" />
        </span>
        {hero && <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{title}</span>}
        {!hero && !medium && <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{label}</span>}
        {hero && action && <span className="shrink-0 rounded-full bg-foreground px-3 py-1.5 text-[13px] font-semibold text-background">{action}</span>}
      </span>
      <span className="w-full min-w-0">
        {medium && <span className="block truncate text-[13px] text-muted-foreground">{label}</span>}
        <span className={cn(
          'block truncate font-semibold tracking-[-0.02em] tabular-nums',
          hero ? 'text-[2.25rem] leading-none' : medium ? 'mt-0.5 text-[1.25rem] leading-tight' : 'text-[14px] font-medium',
          muted ? 'text-muted-foreground/70' : tone === 'done' ? 'text-emerald-400' : toneText(tone),
        )}>{value}</span>
        {(hero || medium) && meta && <span className={cn('mt-1.5 block truncate text-muted-foreground', hero ? 'text-[13px]' : 'text-[12px]')}>{meta}</span>}
      </span>
    </button>
  );
}

const iconFor = {MOT: ClipboardCheck, 'Road tax': Landmark, 'Insurance renewal': ShieldCheck, Service: Wrench, 'Tyre change': CircleDot};
const shortLabel = {MOT: 'MOT', 'Road tax': 'Road tax', 'Insurance renewal': 'Insurance', Service: 'Service', 'Tyre change': 'Tyres', 'Finance payment': 'Finance', 'Insurance payment': 'Premium', 'Lease payment': 'Lease', 'Congestion charge': 'Congestion', 'Clean air zone': 'ULEZ / CAZ', 'Parking notice': 'Parking', 'Speeding notice': 'Speeding', 'Bus lane notice': 'PCN'};
const MAX_CELLS = 12;

export function Dashboard({account, openItem, openCar, openSetup, newItem, openBooking, go}) {
  const [selected, setSelected] = useState(0);
  const carIndex = Math.min(selected, account.cars.length - 1);
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const find = category => items.find(item => item.category === category);
  const monthly = monthlyTotal(items);
  const booking = openBookings(account).find(entry => entry.car === carIndex);
  const progress = setupProgress(car);

  // Everything worth a cell, with an urgency score (lower = more important).
  const cells = [];
  for (const item of items) {
    const category = categoryOf(item.category);
    const days = daysUntil(item.due);
    if (category.group === 'fines' || category.group === 'payments' || iconFor[item.category]) {
      cells.push({
        key: `item-${item.index}`,
        score: (days ?? 365) - (category.group === 'fines' ? 21 : 0),
        icon: category.icon,
        label: shortLabel[item.category] || itemTitle(item),
        longLabel: itemTitle(item),
        title: itemTitle(item),
        value: countdown(item.due) || 'No date',
        meta: [displayDate(item.due), formatMoney(item.amount)].filter(Boolean).join(' · '),
        action: category.group === 'fines' ? 'Pay' : category.bookable ? 'Book' : undefined,
        tone: toneFor(item.due),
        onClick: () => openItem(item),
      });
    }
  }
  for (const category of Object.keys(iconFor)) {
    if (!find(category)) {
      cells.push({key: `add-${category}`, score: 10000, icon: iconFor[category], label: shortLabel[category], title: shortLabel[category], value: 'Add date', muted: true, onClick: () => newItem({car: carIndex, category})});
    }
  }
  if (booking) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(booking.slot || booking.dates?.[0] || '')?.[0];
    cells.push({
      key: `booking-${booking.id}`,
      score: date ? daysUntil(date) + 3 : 30,
      icon: CalendarCheck,
      label: 'Booking',
      longLabel: bookingTitle(booking),
      title: bookingTitle(booking),
      value: statusLabel(booking.status),
      tone: booking.status === 'confirmed' ? 'done' : undefined,
      meta: date ? `${statusLabel(booking.status)} · ${displayDate(date)}` : statusLabel(booking.status),
      onClick: () => openBooking(booking.id),
    });
  }
  cells.sort((a, b) => a.score - b.score);
  cells.splice(cells.findIndex(cell => cell.muted) < 0 ? cells.length : cells.findIndex(cell => cell.muted), 0,
    {key: 'monthly', score: 9999, icon: Banknote, label: 'Monthly', title: 'Monthly payments', value: formatMoney(monthly) || '£0', onClick: () => openCar(carIndex)});
  const overflow = cells.length > MAX_CELLS ? cells.length - (MAX_CELLS - 1) : 0;
  const shown = overflow ? cells.slice(0, MAX_CELLS - 1) : cells;
  const sizeAt = index => index === 0 && !shown[0].muted ? 'hero' : index <= 2 && !shown[index].muted ? 'medium' : 'small';

  return (
    <>
      <div className="flex h-12 items-center"><Wordmark /></div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <h1 className="text-[1.625rem] leading-tight font-semibold tracking-[-0.03em]">{greeting()}{account.name ? `, ${account.name}` : ''}.</h1>
      </div>

      <div className="-mx-5 mt-4 flex items-center gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none]">
        {account.cars.map((entry, index) => (
          <button
            key={entry.reg}
            type="button"
            aria-label={index === carIndex ? `Open ${entry.reg}` : `Show ${entry.reg}`}
            aria-pressed={index === carIndex}
            onClick={() => index === carIndex ? openCar(index) : setSelected(index)}
            className={cn('shrink-0 cursor-pointer rounded-md transition-opacity duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none', index !== carIndex && 'opacity-45 hover:opacity-80')}
          >
            <Plate reg={entry.reg} />
          </button>
        ))}
        <button type="button" onClick={() => go('vehicle')} aria-label="Add a vehicle" className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-dashed border-white/20 text-muted-foreground hover:text-foreground">
          <Plus className="size-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => openCar(carIndex)} className="ml-auto flex h-8 shrink-0 cursor-pointer items-center gap-0.5 text-[13px] text-muted-foreground hover:text-foreground">
          Details<ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      {!progress.complete && (
        <button type="button" onClick={() => openSetup(carIndex)} className="mt-3 flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3.5 text-left text-[13px] transition-colors hover:bg-white/[0.03]">
          <span className="font-medium">Finish setting up</span>
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-foreground" style={{width: `${(progress.done / progress.total) * 100}%`}} /></span>
          <span className="text-muted-foreground tabular-nums">{progress.done}/{progress.total}</span>
        </button>
      )}

      <div className="mt-3 grid grid-cols-6 gap-2">
        {shown.map((cell, index) => {
          const size = sizeAt(index);
          return <Cell key={cell.key} size={size} {...cell} label={size === 'medium' && cell.longLabel ? cell.longLabel : cell.label} />;
        })}
        {overflow > 0 && (
          <button type="button" onClick={() => openCar(carIndex)} className="col-span-2 flex cursor-pointer flex-col items-start justify-end gap-1 rounded-2xl border border-dashed border-white/15 p-3 text-left text-muted-foreground hover:text-foreground">
            <span className="text-[14px] font-medium">+{overflow} more</span>
          </button>
        )}
      </div>
    </>
  );
}
