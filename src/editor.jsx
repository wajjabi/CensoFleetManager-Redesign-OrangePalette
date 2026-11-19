import {useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {CalendarCheck, CalendarDays, CalendarPlus, Check, ChevronDown, ChevronRight, CreditCard, Trash2, X} from 'lucide-react';
import {Plate} from '@/components/parts';
import {PrimaryButton, ease} from '@/flow';
import {categories, categoryOf, groups, itemTitle} from '@/lib/categories';
import {exportIcs} from '@/lib/ics';
import {paidOn} from '@/lib/payments';
import {addMonths, dateIn, displayDate, formatMoney, relativeDays} from '@/lib/store';
import {cn} from '@/lib/utils';

const nextActions = ['Review notice', 'Pay', 'Challenge', 'Respond to notice', 'Pay fixed penalty', 'Other'];
const longDate = date => date
  ? new Intl.DateTimeFormat('en-GB', {weekday: 'short', day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(date + 'T12:00'))
  : '';

function Label({children}) {
  return <h2 className="mb-2.5 px-1 text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{children}</h2>;
}

function Card({children, className}) {
  return <div className={cn('rounded-2xl border border-border bg-card', className)}>{children}</div>;
}

function Segmented({options, value, onChange, label}) {
  return (
    <div className="grid gap-1 rounded-xl bg-secondary/70 p-1" style={{gridTemplateColumns: `repeat(${options.length}, 1fr)`}} role="radiogroup" aria-label={label}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative h-10 cursor-pointer rounded-lg text-[13px] font-medium transition-colors duration-200',
              selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {selected && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-white/10" transition={{duration: 0.3, ease}} />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Chip({selected, children, onClick}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none',
        selected ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function TypeSheet({open, value, onPick, onClose}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-label="Choose a type"
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t border-white/10 bg-popover px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
            initial={{y: '100%'}}
            animate={{y: 0}}
            exit={{y: '100%'}}
            transition={{duration: 0.38, ease}}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
            {groups.map(group => (
              <section key={group.id} className="mb-5">
                <Label>{group.label}</Label>
                <div className="grid grid-cols-3 gap-2">
                  {categories.filter(option => option.group === group.id).map(option => {
                    const Icon = option.icon;
                    const selected = option.id === value;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onPick(option.id)}
                        className={cn(
                          'flex min-h-[84px] cursor-pointer flex-col items-start justify-between gap-2 rounded-2xl border p-3 text-left transition-colors duration-200',
                          selected ? 'border-foreground/80 bg-white/[0.06]' : 'border-border bg-card hover:bg-white/[0.03]',
                        )}
                      >
                        <Icon className="size-[18px]" aria-hidden="true" />
                        <span className="text-[12px] leading-snug font-medium">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function ActionRow({icon: Icon, children, meta, onClick, destructive}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-14 w-full cursor-pointer items-center gap-3.5 px-4 text-left text-[15px] transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none',
        destructive && 'text-destructive',
      )}
    >
      <Icon className="size-[18px] shrink-0 opacity-80" aria-hidden="true" />
      <span className="flex-1">{children}</span>
      {meta && <span className="text-[13px] text-muted-foreground">{meta}</span>}
      {!destructive && <ChevronRight className="size-4 text-muted-foreground/60" aria-hidden="true" />}
    </button>
  );
}

export function ItemEditor({account, item, photo, onBack, onSave, onDone, onDelete, onPay, onBook}) {
  const existing = item.index !== undefined;
  const [categoryId, setCategoryId] = useState(item.category);
  const [car, setCar] = useState(Number(item.car) || 0);
  const [due, setDue] = useState(item.due || '');
  const [repeat, setRepeat] = useState(Number(item.repeat ?? categoryOf(item.category).repeat ?? 0));
  const [amount, setAmount] = useState(item.amount ?? '');
  const [detail, setDetail] = useState(item.detail || '');
  const [title, setTitle] = useState(item.title || '');
  const [nextAction, setNextAction] = useState(item.nextAction || '');
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState('');
  const dateRef = useRef(null);
  const category = categoryOf(categoryId);
  const Icon = category.icon;
  const notice = Boolean(category.notice);
  const showAmount = category.amount || notice;

  function pickType(id) {
    setCategoryId(id);
    if (!existing) setRepeat(categoryOf(id).repeat ?? 0);
    setSheet(false);
  }
  function save() {
    if (!due) return setError('Choose a date.');
    if (category.custom && !title.trim()) return setError('Give it a name.');
    onSave({category: categoryId, car, due, repeat: notice ? 0 : repeat, amount, detail, title: title.trim(), nextAction: notice ? nextAction : ''});
  }
  const openPicker = () => { try { dateRef.current.showPicker(); } catch { dateRef.current.focus(); } };

  const today = dateIn(0);
  const quick = notice
    ? [{label: '7 days', date: dateIn(7)}, {label: '14 days', date: dateIn(14)}, {label: '28 days', date: dateIn(28)}]
    : [{label: '1 month', date: addMonths(today, 1)}, {label: '3 months', date: addMonths(today, 3)}, {label: '6 months', date: addMonths(today, 6)}, {label: '1 year', date: addMonths(today, 12)}];
  const custom = due && !quick.some(option => option.date === due);
  const repeatChoice = [0, 1, 12].includes(repeat) ? repeat : 'more';
  const nextDue = repeat > 0 && item.due ? addMonths(item.due, repeat) : '';
  const canPay = onPay && existing && !item.done && category.group === 'fines';
  const canBook = onBook && category.bookable && !item.done;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <header className="sticky top-0 z-30 grid grid-cols-[44px_1fr_44px] items-center bg-background/80 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1 backdrop-blur-xl">
        <button type="button" onClick={onBack} aria-label="Close" className="flex size-11 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground">
          <X className="size-5" aria-hidden="true" />
        </button>
        <span className="text-center text-[13px] font-medium text-muted-foreground">{existing ? 'Edit reminder' : notice ? 'New notice' : 'New reminder'}</span>
      </header>

      <main className="flex-1 px-5 pb-36">
        <motion.div initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} transition={{duration: 0.4, ease}}>
          {/* Hero */}
          <div className="flex items-center gap-4 pt-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-[20px] bg-gradient-to-b from-white/[0.12] to-white/[0.04] ring-1 ring-white/10">
              <Icon className="size-7" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => setSheet(true)} className="group flex max-w-full cursor-pointer items-center gap-1.5 text-left">
                <span className="truncate text-[1.75rem] leading-tight font-semibold tracking-[-0.03em]">{category.custom && title ? title : category.label}</span>
                <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
              </button>
              <div className="relative mt-2 inline-flex">
                <Plate reg={account.cars[car]?.reg || ''} />
                {account.cars.length > 1 && (
                  <select aria-label="Vehicle" value={car} onChange={event => setCar(Number(event.target.value))} className="absolute inset-0 cursor-pointer opacity-0">
                    {account.cars.map((entry, i) => <option key={entry.reg} value={i}>{entry.reg}</option>)}
                  </select>
                )}
              </div>
            </div>
          </div>

          {item.done && (
            <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-400/10 px-3 py-1.5 text-[13px] text-emerald-400">
              <Check className="size-3.5" aria-hidden="true" />
              {item.payment ? `Paid ${formatMoney(item.payment.total)} on ${paidOn(item.payment)}` : `Completed ${displayDate(item.lastDone || item.due)}`}
            </p>
          )}
          {photo && <img className="mt-6 max-h-60 w-full rounded-2xl border border-border bg-card object-contain" src={photo} alt="Photo of the notice" />}

          {category.custom && (
            <section className="mt-8">
              <Label>Name</Label>
              <Card>
                <input value={title} onChange={event => { setTitle(event.target.value); setError(''); }} maxLength={60} placeholder="What needs doing?" className="h-14 w-full rounded-2xl bg-transparent px-4 text-[17px] outline-none placeholder:text-muted-foreground/50" />
              </Card>
            </section>
          )}

          {/* When */}
          <section className="mt-8">
            <Label>{notice ? 'Deadline' : category.group === 'payments' ? 'Next payment' : category.group === 'legal' ? 'Renewal date' : 'Due'}</Label>
            <Card className={cn('p-4', error === 'Choose a date.' && 'border-destructive/50')}>
              <button type="button" onClick={openPicker} className="flex w-full cursor-pointer items-center gap-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-[1.375rem] leading-tight font-semibold tracking-[-0.02em]', !due && 'text-muted-foreground/60')}>
                    {due ? longDate(due) : 'Choose a date'}
                  </span>
                  {due && <span className="mt-1 block text-[13px] text-muted-foreground">{relativeDays(due)}</span>}
                </span>
                <span className="flex size-10 items-center justify-center rounded-full bg-secondary"><CalendarDays className="size-[18px]" aria-hidden="true" /></span>
              </button>
              <input
                ref={dateRef}
                type="date"
                value={due}
                onChange={event => { setDue(event.target.value); setError(''); }}
                aria-label="Date"
                tabIndex={-1}
                className="pointer-events-none absolute h-px w-px opacity-0 [color-scheme:dark]"
              />
              <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto border-t border-border px-4 pt-4 [scrollbar-width:none]">
                {quick.map(option => (
                  <Chip key={option.label} selected={due === option.date} onClick={() => { setDue(option.date); setError(''); }}>{option.label}</Chip>
                ))}
                <Chip selected={custom} onClick={openPicker}><CalendarDays className="size-3.5" aria-hidden="true" />{custom ? displayDate(due) : 'Pick'}</Chip>
              </div>
            </Card>
          </section>

          {/* Repeats */}
          {!notice && (
            <section className="mt-6">
              <Label>Repeats</Label>
              <Segmented
                label="Repeats"
                value={repeatChoice}
                onChange={value => setRepeat(value === 'more' ? (repeatChoice === 'more' ? repeat : 6) : value)}
                options={[{value: 0, label: 'Once'}, {value: 1, label: 'Monthly'}, {value: 12, label: 'Yearly'}, {value: 'more', label: 'Other'}]}
              />
              {repeatChoice === 'more' && (
                <div className="mt-2 flex gap-2">
                  {[3, 6, 24].map(months => (
                    <Chip key={months} selected={repeat === months} onClick={() => setRepeat(months)}>
                      Every {months === 24 ? '2 years' : `${months} months`}
                    </Chip>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Amount */}
          {showAmount && (
            <section className="mt-6">
              <Label>{category.group === 'payments' ? 'Amount each time' : 'Amount'}</Label>
              <Card className="flex items-baseline gap-0.5 px-4 py-3">
                <span className={cn('text-[2rem] font-semibold tracking-[-0.03em]', amount === '' ? 'text-muted-foreground/40' : 'text-foreground')}>£</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder="0.00"
                  aria-label="Amount in pounds"
                  className="w-full min-w-0 bg-transparent text-[2rem] font-semibold tracking-[-0.03em] tabular-nums outline-none placeholder:text-muted-foreground/40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
              </Card>
            </section>
          )}

          {/* Next step for notices */}
          {notice && (
            <section className="mt-6">
              <Label>Next step</Label>
              <div className="flex flex-wrap gap-2">
                {nextActions.map(option => {
                  const value = option === 'Review notice' ? '' : option;
                  return <Chip key={option} selected={nextAction === value} onClick={() => setNextAction(value)}>{option}</Chip>;
                })}
              </div>
            </section>
          )}

          {/* Details */}
          <section className="mt-6">
            <Label>{notice ? 'Reference' : category.id === 'Parking permit' ? 'Permit number or zone' : category.group === 'payments' ? 'Provider' : 'Notes'}</Label>
            <Card>
              <textarea
                value={detail}
                onChange={event => setDetail(event.target.value)}
                maxLength={300}
                rows={notice || category.group === 'payments' ? 1 : 2}
                placeholder="Optional"
                className="block w-full resize-none rounded-2xl bg-transparent px-4 py-4 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/50 [field-sizing:content]"
              />
            </Card>
          </section>

          {/* Actions on an existing item */}
          {existing && (
            <section className="mt-8">
              <Card className="divide-y divide-border overflow-hidden">
                {canBook && <ActionRow icon={CalendarCheck} onClick={() => onBook({car, types: [categoryId]})}>Book it in</ActionRow>}
                {!item.done && (
                  <ActionRow icon={Check} meta={nextDue ? `Next ${displayDate(nextDue)}` : undefined} onClick={() => onDone(item.index)}>
                    {category.action || 'Mark done'}
                  </ActionRow>
                )}
                {!item.done && item.due && (
                  <ActionRow icon={CalendarPlus} onClick={() => exportIcs([item], account, itemTitle(item)).catch(() => {})}>Add to calendar</ActionRow>
                )}
                <ActionRow icon={Trash2} destructive onClick={() => { if (window.confirm('Delete this reminder?')) onDelete(item.index); }}>Delete</ActionRow>
              </Card>
            </section>
          )}
        </motion.div>
      </main>

      {/* Sticky footer */}
      <footer className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md bg-gradient-to-t from-background via-background/95 to-transparent px-5 pt-6 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {error && <p role="alert" className="mb-2 text-center text-sm text-destructive">{error}</p>}
        {canPay ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <PrimaryButton type="button" onClick={() => onPay(item)}>
              <CreditCard className="size-4" aria-hidden="true" />
              <span className="font-semibold">Pay {amount ? formatMoney(amount) : 'now'}</span>
            </PrimaryButton>
            <button type="button" onClick={save} className="h-14 cursor-pointer rounded-[13px] border border-border bg-card px-5 text-[15px] font-medium transition-colors hover:bg-white/[0.04]">Save</button>
          </div>
        ) : (
          <PrimaryButton type="button" onClick={save}><span className="font-semibold">{existing ? 'Save changes' : notice ? 'Save notice' : 'Save reminder'}</span></PrimaryButton>
        )}
      </footer>

      <TypeSheet open={sheet} value={categoryId} onPick={pickType} onClose={() => setSheet(false)} />
    </div>
  );
}
