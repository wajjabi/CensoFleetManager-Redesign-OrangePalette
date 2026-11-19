import {useState} from 'react';
import {CalendarCheck, ChevronRight, CircleDot, ClipboardCheck, Landmark, Plus, ShieldCheck, Ticket, Wrench} from 'lucide-react';
import {Plate} from '@/components/parts';
import {ItemRow, activeItems, monthlyTotal, toneFor} from '@/car';
import {Wordmark} from '@/flow';
import {categoryOf, isNotice} from '@/lib/categories';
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

function Stat({label, value, tone}) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3 py-2.5">
      <div className={cn('text-[1.25rem] leading-tight font-semibold tabular-nums', tone && toneText(tone))}>{value}</div>
      <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

function Tile({icon: Icon, label, value, tone, onClick, muted}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-2xl border border-border bg-card p-3 text-left transition-colors duration-200 hover:bg-white/[0.03] focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none active:bg-white/[0.05]"
    >
      <span className={cn(
        'flex size-8 items-center justify-center rounded-full bg-secondary',
        tone === 'urgent' && 'bg-destructive/15 text-destructive',
        tone === 'soon' && 'bg-amber-400/15 text-amber-300',
      )}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="w-full min-w-0">
        <span className="block truncate text-[12px] text-muted-foreground">{label}</span>
        <span className={cn('mt-0.5 block truncate text-[14px] font-medium tabular-nums', muted ? 'text-muted-foreground/70' : toneText(tone))}>{value}</span>
      </span>
    </button>
  );
}

export function Dashboard({account, openItem, openCar, openSetup, newItem, openBooking, go}) {
  const [selected, setSelected] = useState(0);
  const carIndex = Math.min(selected, account.cars.length - 1);
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const find = category => items.find(item => item.category === category);
  const tickets = items.filter(item => categoryOf(item.category).group === 'fines');
  const overdue = items.filter(item => daysUntil(item.due) < 0).length;
  const soon = items.filter(item => { const days = daysUntil(item.due); return days !== null && days >= 0 && days <= 30; }).length;
  const monthly = monthlyTotal(items);
  const next = [...items.filter(isNotice), ...items.filter(item => !isNotice(item))]
    .filter((item, i, list) => list.indexOf(item) === i).slice(0, 3);
  const booking = openBookings(account).find(entry => entry.car === carIndex);
  const progress = setupProgress(car);

  const tile = (category, icon, label) => {
    const item = find(category);
    return (
      <Tile
        key={category}
        icon={icon}
        label={label}
        value={item ? countdown(item.due) : 'Add date'}
        tone={item && toneFor(item.due)}
        muted={!item}
        onClick={() => item ? openItem(item) : newItem({car: carIndex, category})}
      />
    );
  };
  const ticketTone = tickets.some(item => daysUntil(item.due) < 0) ? 'urgent' : tickets.length ? 'soon' : undefined;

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

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Overdue" value={overdue} tone={overdue ? 'urgent' : undefined} />
        <Stat label="Due in 30 days" value={soon} tone={soon ? 'soon' : undefined} />
        <Stat label="Monthly" value={formatMoney(monthly) || '£0'} />
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {tile('MOT', ClipboardCheck, 'MOT')}
        {tile('Road tax', Landmark, 'Road tax')}
        {tile('Insurance renewal', ShieldCheck, 'Insurance')}
        {tile('Service', Wrench, 'Service')}
        {tile('Tyre change', CircleDot, 'Tyres')}
        <Tile
          icon={Ticket}
          label="Tickets"
          value={tickets.length ? `${tickets.length} open` : 'None'}
          tone={ticketTone}
          muted={!tickets.length}
          onClick={() => tickets.length === 1 ? openItem(tickets[0]) : tickets.length ? openCar(carIndex) : go('scan')}
        />
      </div>

      <h2 className="mt-5 mb-2 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Next up</h2>
      {next.length ? (
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card [&>button]:py-2.5">
          {next.map(item => <ItemRow key={item.index} item={item} account={account} onOpen={openItem} />)}
        </div>
      ) : <p className="text-[14px] text-muted-foreground">Nothing due. Add dates from the tiles above.</p>}

      {booking && (
        <button
          type="button"
          onClick={() => openBooking(booking.id)}
          className="mt-2 flex h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-4 text-left transition-colors hover:bg-white/[0.03]"
        >
          <CalendarCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{bookingTitle(booking)}</span>
          <span className={cn('shrink-0 text-[13px]', booking.status === 'confirmed' ? 'text-emerald-400' : 'text-muted-foreground')}>{statusLabel(booking.status)}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        </button>
      )}
    </>
  );
}
