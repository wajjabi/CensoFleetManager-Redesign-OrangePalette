import {useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  ArrowRight, Banknote, Bell, BellPlus, CalendarCheck, CalendarClock, Car, Check, ChevronDown, ChevronRight, FolderOpen, PoundSterling, CircleDot, CircleParking, ClipboardCheck, FileImage,
  FileText, FileUp, Gauge, Landmark, LifeBuoy, Plus, ScanLine, ShieldCheck, Wrench,
} from 'lucide-react';
import {Band, Disclosure, IconTile, Plate, Row} from '@/components/parts';
import {activeItems, monthlyTotal, toneFor} from '@/car';
import {categoryOf, itemTitle} from '@/lib/categories';
import {bookingTitle, openBookings, statusLabel} from '@/lib/bookings';
import {daysUntil, displayDate, formatMoney, formatReg} from '@/lib/store';
import {groupTone, pillFor} from '@/lib/theme';
import {setupSteps} from '@/setup';
import {attentionCount} from '@/inbox';
import {cn} from '@/lib/utils';

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

// Short countdown: "12 days", "Today", "3d overdue".
const countdown = due => {
  const days = daysUntil(due);
  if (days === null) return 'No date';
  if (days < 0) return `${-days}d overdue`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 60) return `${days} days`;
  return displayDate(due).replace(/^\d+ /, '');
};

// Setup questions as carousel cards, most important first (the legal ones lead).
// `tracks` lists the reminders that already answer a question, so a date added any other way counts too.
const setupCards = [
  {key: 'mot', label: 'MOT', icon: ClipboardCheck, group: 'legal', cta: 'Add date', tracks: ['MOT']},
  {key: 'tax', label: 'Road tax', icon: Landmark, group: 'legal', cta: 'Add date', tracks: ['Road tax']},
  {key: 'insurance', label: 'Insurance', icon: ShieldCheck, group: 'legal', cta: 'Add details', tracks: ['Insurance renewal']},
  {key: 'service', label: 'Service', icon: Wrench, group: 'upkeep', cta: 'Add date', tracks: ['Service']},
  {key: 'tyres', label: 'Tyres', icon: CircleDot, group: 'upkeep', cta: 'Check tyres', tracks: ['Tyre change']},
  {key: 'finance', label: 'Finance', icon: Banknote, group: 'payments', cta: 'Answer', tracks: ['Finance payment', 'Lease payment']},
  {key: 'mileage', label: 'Mileage', icon: Gauge, group: 'other', cta: 'Add mileage', tracks: []},
  {key: 'breakdown', label: 'Breakdown', icon: LifeBuoy, group: 'legal', cta: 'Answer', tracks: ['Breakdown cover']},
  {key: 'permit', label: 'Parking permit', icon: CircleParking, group: 'legal', cta: 'Answer', tracks: ['Parking permit']},
  {key: 'documents', label: 'Documents', icon: FileText, group: 'other', cta: 'Add documents', tracks: []},
];
const questionOf = Object.fromEntries(setupSteps.map(step => [step.key, step.question]));

const legal = [
  {id: 'MOT', label: 'MOT', icon: ClipboardCheck},
  {id: 'Road tax', label: 'Tax', icon: Landmark},
  {id: 'Insurance renewal', label: 'Insurance', icon: ShieldCheck},
];
const LIST_MAX = 3;

function SectionLabel({children, aside}) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between gap-3">
      <h2 className="f-label">{children}</h2>
      {aside}
    </div>
  );
}

// Swipe through what's still unknown about the car. Disappears once everything is answered.
function SetupCarousel({car, items, onOpen}) {
  const isDone = card => car.setup?.[card.key] === 'answered' || card.tracks.some(id => items.some(item => item.category === id));
  const open = setupCards.filter(card => !isDone(card));
  if (!open.length) return null;
  // Skipped questions go to the back of the queue.
  open.sort((a, b) => (car.setup?.[a.key] === 'skipped') - (car.setup?.[b.key] === 'skipped'));
  const done = setupCards.length - open.length;
  return (
    <section className="mt-5" aria-label="Set up your car">
      <div className="mb-2.5 flex items-center gap-3">
        <h2 className="f-label shrink-0">Set up your car</h2>
        <span className="f-meter h-2.5 min-w-0 flex-1"><i style={{width: `${Math.max(4, (done / setupCards.length) * 100)}%`}} /></span>
        <span className="shrink-0 font-display text-[14px] font-bold tabular-nums">{done}/{setupCards.length}</span>
      </div>
      <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pt-0.5 pb-2.5 [scrollbar-width:none]">
        {open.map(card => {
          const colour = groupTone[card.group];
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onOpen(card.key)}
              className="f-card-sm f-press flex w-[78%] shrink-0 snap-start items-center gap-3 bg-paper p-3 text-left"
            >
              <IconTile icon={card.icon} bg={colour.bg} fg={colour.fg} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-display text-[15px] leading-tight font-bold">{questionOf[card.key]}</span>
                <span className="mt-1 flex items-center gap-1 text-[12px] font-extrabold tracking-[0.06em] uppercase">{card.cta}<ArrowRight className="size-3.5" aria-hidden="true" /></span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// The single most urgent thing, big enough to act on without opening it.
function NextUp({entry}) {
  const urgent = entry.tone === 'urgent';
  const soon = entry.tone === 'soon';
  const colour = groupTone[entry.group] || groupTone.other;
  return (
    <button
      type="button"
      onClick={entry.onClick}
      className={cn('f-card f-press flex w-full items-center gap-3.5 p-3.5 text-left', urgent ? 'bg-red text-white' : soon ? 'bg-yellow' : 'bg-paper')}
    >
      <IconTile icon={entry.icon} bg={urgent || soon ? 'bg-paper' : colour.bg} fg={urgent || soon ? 'text-ink' : colour.fg} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[17px] leading-tight font-bold">{entry.title}</span>
        <span className="mt-1 block truncate text-[14px] font-semibold">{entry.meta}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <span className="font-display text-[1.625rem] leading-none font-bold tracking-[-0.02em] tabular-nums">{entry.value}</span>
        {entry.action && <span className="f-pill bg-paper text-ink">{entry.action}<ArrowRight aria-hidden="true" /></span>}
      </span>
    </button>
  );
}

// "Am I OK to drive?" in one glance: MOT, tax and insurance.
function RoadLegal({items, onOpen, onAdd}) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
        {legal.map(({id, label, icon: Icon}) => {
          const item = items.find(entry => entry.category === id);
          const days = item ? daysUntil(item.due) : null;
          const state = !item || days === null ? 'unknown' : days < 0 ? 'expired' : days <= 30 ? 'soon' : 'valid';
          return (
            <button
              key={id}
              type="button"
              onClick={() => item ? onOpen(item) : onAdd(id)}
              className={cn(
                'f-card-sm f-press flex min-w-0 flex-col gap-1.5 px-2.5 py-2.5 text-left',
                state === 'valid' && 'bg-green', state === 'soon' && 'bg-yellow', state === 'expired' && 'bg-red text-white',
                state === 'unknown' && 'border-dashed bg-paper shadow-none',
              )}
            >
              <span className="font-display text-[15px] leading-none font-bold">{label}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper text-ink">
                  {state === 'valid' ? <Check className="size-3 [stroke-width:4]" aria-hidden="true" /> : state === 'unknown' ? <Plus className="size-3 [stroke-width:4]" aria-hidden="true" /> : <Icon className="size-3" aria-hidden="true" />}
                </span>
                <span className="truncate text-[12px] font-bold">
                  {state === 'unknown' ? 'Add' : state === 'expired' ? 'Expired' : state === 'soon' ? `${days} days` : displayDate(item.due).replace(/ \d{4}$/, '')}
                </span>
              </span>
            </button>
          );
        })}
    </div>
  );
}

// The app's main jobs, one tap from home.
function QuickActions({actions}) {
  return (
    <section className="mt-5" aria-label="Quick actions">
      <SectionLabel>Quick actions</SectionLabel>
      <div className="grid grid-cols-4 gap-2.5">
        {actions.map(({label, icon, bg, fg, onClick}) => (
          <button key={label} type="button" onClick={onClick} className="f-card-sm f-press flex min-w-0 flex-col items-center gap-1.5 bg-paper px-1 pt-2.5 pb-2 text-center">
            <IconTile icon={icon} bg={bg} fg={fg} size="sm" />
            <span className="font-display text-[12px] leading-tight font-bold">{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Dashboard({account, openItem, openCar, openSetup, newItem, openDocs, openBooking, bookService, go}) {
  const [selected, setSelected] = useState(0);
  const carIndex = Math.min(selected, account.cars.length - 1);
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const monthly = monthlyTotal(items);
  const dueSoon = items.filter(item => { const days = daysUntil(item.due); return days !== null && days <= 30; })
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const paid = account.reminders.filter(item => item.car === carIndex && item.payment).reduce((sum, item) => sum + (Number(item.payment.total) || 0), 0);
  const carDocs = (account.documents || []).filter(doc => doc.car === carIndex);
  const allDocs = carDocs.length;
  const docs = carDocs.slice(-2).reverse();
  const booking = openBookings(account).find(entry => entry.car === carIndex);
  
  // Everything with a date, most urgent first. Tickets jump the queue because late payment costs more.
  const entries = items.map(item => {
    const category = categoryOf(item.category);
    return {
      key: `item-${item.index}`,
      score: (daysUntil(item.due) ?? 365) - (category.group === 'fines' ? 21 : 0),
      icon: category.icon,
      group: category.group,
      title: itemTitle(item),
      value: countdown(item.due),
      meta: [displayDate(item.due), formatMoney(item.amount)].filter(Boolean).join(' · '),
      action: category.group === 'fines' ? 'Pay' : category.bookable ? 'Book' : undefined,
      tone: toneFor(item.due),
      onClick: () => openItem(item),
    };
  });
  if (booking) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(booking.slot || booking.dates?.[0] || '')?.[0];
    entries.push({
      key: `booking-${booking.id}`,
      score: date ? daysUntil(date) + 3 : 30,
      icon: CalendarCheck,
      group: 'upkeep',
      title: bookingTitle(booking),
      value: statusLabel(booking.status),
      meta: date ? displayDate(date) : 'Booking',
      tone: booking.status === 'confirmed' ? 'done' : 'info',
      onClick: () => openBooking(booking.id),
    });
  }
  entries.sort((a, b) => a.score - b.score);
  const [next, ...rest] = entries;
  const listed = rest.slice(0, LIST_MAX);

  const actions = [
    {label: 'Scan a ticket', icon: ScanLine, bg: 'bg-purple', fg: 'text-white', onClick: () => go('scan')},
    {label: 'Book a service', icon: CalendarCheck, bg: 'bg-green', fg: 'text-ink', onClick: () => bookService(carIndex)},
    {label: 'Add a document', icon: FileUp, bg: 'bg-blue', fg: 'text-ink', onClick: () => openDocs(carIndex)},
    {label: 'Add a reminder', icon: BellPlus, bg: 'bg-yellow', fg: 'text-ink', onClick: () => newItem({car: carIndex, category: 'Other'})},
  ];

  const legalStates = legal.map(({id}) => {
    const item = items.find(entry => entry.category === id);
    const days = item ? daysUntil(item.due) : null;
    return !item || days === null ? 'unknown' : days < 0 ? 'expired' : days <= 30 ? 'soon' : 'valid';
  });
  const legalProblem = legalStates.filter(state => state === 'expired' || state === 'soon').length;
  const legalUnknown = legalStates.filter(state => state === 'unknown').length;
  const legalSummary = legalStates.includes('expired') ? 'Something has expired' : legalProblem ? `${legalProblem} due soon`
    : legalUnknown === 3 ? 'Add MOT, tax and insurance dates' : legalUnknown ? `All valid · ${legalUnknown} to add` : 'MOT, tax and insurance all valid';

  return (
    <>
      <Band tone="orange" className="relative pb-4">
        <NotificationBell count={attentionCount(account)} onClick={() => go('inbox')} />
        <h1 className="f-h1 mt-1 pr-14 text-[1.5rem] leading-[1.2]">
          {greeting()},{account.name && <> <span className="f-hl px-1.5 py-0 shadow-hard-3">{account.name}.</span></>}
        </h1>
        <p className="mt-2 text-[15px] leading-snug font-semibold">Everything your car needs, and when. We’ll remind you before anything is due.</p>
        <CarSwitcher
          cars={account.cars}
          carIndex={carIndex}
          onPick={setSelected}
          onDetails={() => openCar(carIndex)}
          onAdd={() => go('vehicle')}
        />
      </Band>

      <SetupCarousel car={car} items={items} onOpen={key => openSetup(carIndex, [key])} />

      <QuickActions actions={actions} />

      {next && (
        <section className="mt-5" aria-label="Next up">
          <SectionLabel>Next up</SectionLabel>
          <NextUp entry={next} />
        </section>
      )}

      <div className="mt-5">
        {listed.length > 0 && (
          <Disclosure
            icon={CalendarClock}
            iconBg="bg-yellow"
            title="Coming up"
            summary={`${listed.length} more${rest.length > listed.length ? ` of ${rest.length}` : ''} · next ${rest[0].value.toLowerCase()}`}
            className="mt-0"
          >
            <div className="f-list is-compact">
              {listed.map(entry => {
                const colour = groupTone[entry.group] || groupTone.other;
                return (
                  <Row
                    key={entry.key}
                    icon={entry.icon}
                    iconBg={colour.bg}
                    iconFg={colour.fg}
                    iconSize="sm"
                    title={entry.title}
                    meta={entry.meta}
                    trailing={<span className={cn('f-pill shrink-0', pillFor(entry.tone))}>{entry.value}</span>}
                    onClick={entry.onClick}
                  />
                );
              })}
            </div>
            {entries.length > LIST_MAX + 1 && (
              <button type="button" onClick={() => openCar(carIndex)} className="f-link mt-3 text-[14px]">See all {entries.length}<ChevronRight className="size-4" aria-hidden="true" /></button>
            )}
          </Disclosure>
        )}

        {(monthly > 0 || dueSoon > 0 || paid > 0) && (
          <Disclosure
            icon={PoundSterling}
            iconBg="bg-purple"
            iconFg="text-white"
            title="Money"
            summary={[monthly > 0 && `${formatMoney(monthly)} a month`, dueSoon > 0 && `${formatMoney(dueSoon)} due soon`].filter(Boolean).join(' · ') || `${formatMoney(paid)} paid`}
            className={listed.length ? undefined : 'mt-0'}
          >
            <div className="grid grid-cols-3 gap-2.5">
              {[
                {label: 'Each month', value: monthly, bg: 'bg-purple text-white'},
                {label: 'Due in 30 days', value: dueSoon, bg: 'bg-yellow'},
                {label: 'Paid with Fleet', value: paid, bg: 'bg-green'},
              ].filter(stat => stat.value > 0).map(stat => (
                <div key={stat.label} className={cn('f-card-sm min-w-0 p-2.5', stat.bg)}>
                  <span className="block truncate font-display text-[1.25rem] leading-none font-bold tabular-nums">{formatMoney(stat.value)}</span>
                  <span className="mt-1.5 block font-display text-[12px] leading-tight font-bold">{stat.label}</span>
                </div>
              ))}
            </div>
          </Disclosure>
        )}

        <Disclosure
          icon={FolderOpen}
          iconBg="bg-blue"
          title="Documents"
          summary={docs.length ? `${allDocs} stored · latest ${docs[0].type}` : 'Keep your V5C and insurance to hand'}
          className={listed.length || monthly > 0 || dueSoon > 0 || paid > 0 ? undefined : 'mt-0'}
        >
          <div className="f-list is-compact">
            {docs.map(doc => (
              <Row key={doc.id} icon={doc.mime?.startsWith('image/') ? FileImage : FileText} iconBg="bg-blue" iconSize="sm" title={doc.type} meta={displayDate(doc.added)} onClick={() => openDocs(carIndex, doc.id)} />
            ))}
            <Row icon={FileUp} iconBg="bg-cream" iconSize="sm" title={docs.length ? 'All documents' : 'Add a document'} meta={docs.length ? undefined : 'Handy if you’re ever stopped'} onClick={() => openDocs(carIndex)} />
          </div>
        </Disclosure>

        <Disclosure
          icon={ShieldCheck}
          iconBg={legalStates.includes('expired') ? 'bg-red-bright' : legalProblem ? 'bg-yellow' : legalUnknown ? 'bg-cream' : 'bg-green'}
          iconFg={legalStates.includes('expired') ? 'text-white' : undefined}
          title="Road legal"
          summary={legalSummary}
          defaultOpen={legalStates.includes('expired')}
        >
          <RoadLegal items={items} onOpen={openItem} onAdd={category => newItem({car: carIndex, category})} />
        </Disclosure>
      </div>
    </>
  );
}

function NotificationBell({count, onClick}) {
  return (
    <button type="button" onClick={onClick} aria-label={count ? `Notifications, ${count} need attention` : 'Notifications'}
      className="f-btn f-btn-secondary f-btn-icon absolute top-3 right-3">
      <Bell aria-hidden="true" />
      {count > 0 && <span className="absolute -top-1.5 -right-1.5 grid min-w-6 place-items-center rounded-full border-[2.5px] border-ink bg-red px-1 text-[12px] font-bold text-white">{count > 9 ? '9+' : count}</span>}
    </button>
  );
}

// One plate on show. Tap it to switch car, open its details or add another.
function CarSwitcher({cars, carIndex, onPick, onDetails, onAdd}) {
  const [open, setOpen] = useState(false);
  const pick = action => { setOpen(false); action(); };
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${cars[carIndex].reg}: car options`}
        onClick={() => setOpen(value => !value)}
        className="group flex cursor-pointer items-center gap-1.5 active:translate-x-[3px] active:translate-y-[3px]"
      >
        <Plate reg={cars[carIndex].reg} />
        <span className="grid size-9 place-items-center rounded-md border-[2.5px] border-ink bg-paper shadow-hard-3">
          <ChevronDown className={cn('size-5 transition-transform duration-300', open && 'rotate-180')} aria-hidden="true" />
        </span>
        {cars.length > 1 && <span className="ml-1 text-[13px] font-bold">{cars.length} cars</span>}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{height: 0, opacity: 0}}
            animate={{height: 'auto', opacity: 1}}
            exit={{height: 0, opacity: 0}}
            transition={{duration: 0.25, ease: [0.2, 0.8, 0.2, 1]}}
            className="-mr-2 overflow-hidden pr-2"
          >
            <div className="f-list is-compact mt-3 mb-1.5">
              {cars.map((entry, index) => index !== carIndex && (
                <Row key={entry.reg} icon={Car} iconBg="bg-yellow" iconSize="sm" title={`Switch to ${formatReg(entry.reg)}`} onClick={() => pick(() => onPick(index))} />
              ))}
              <Row icon={Car} iconBg="bg-orange" iconSize="sm" title="Car details" meta="Every date, charge and document" onClick={() => pick(onDetails)} />
              <Row icon={Plus} iconBg="bg-cream" iconSize="sm" title="Add a vehicle" onClick={() => pick(onAdd)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
