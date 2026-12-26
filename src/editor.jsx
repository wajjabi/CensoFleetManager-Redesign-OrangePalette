import {useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {CalendarCheck, CalendarDays, CalendarPlus, Check, ChevronDown, ChevronRight, CreditCard, ExternalLink, FileImage, Trash2, X} from 'lucide-react';
import {Plate} from '@/components/parts';
import {PrimaryButton, ease, easeBack} from '@/flow';
import {toneOfGroup} from '@/lib/theme';
import {categories, categoryOf, groups, itemTitle} from '@/lib/categories';
import {exportIcs} from '@/lib/ics';
import {paidOn} from '@/lib/payments';
import {payLinksFor} from '@/lib/paylinks';
import {addMonths, dateIn, displayDate, formatMoney, relativeDays} from '@/lib/store';
import {cn} from '@/lib/utils';

const nextActions = ['Review notice', 'Pay', 'Challenge', 'Respond to notice', 'Pay fixed penalty', 'Other'];
// Where a ticket is up to. Paid and cancelled close it.
export const noticeStatuses = [
  {id: 'open', label: 'Open'},
  {id: 'challenging', label: 'Challenging'},
  {id: 'waiting', label: 'Waiting for reply'},
  {id: 'appeal', label: 'At appeal'},
  {id: 'paid', label: 'Paid', closes: true},
  {id: 'cancelled', label: 'Cancelled by issuer', closes: true},
];
export const closesNotice = status => Boolean(noticeStatuses.find(option => option.id === status)?.closes);
const longDate = date => date
  ? new Intl.DateTimeFormat('en-GB', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(date + 'T12:00'))
  : '';

function Label({children}) {
  return <h2 className="f-label mb-3 px-0.5">{children}</h2>;
}

function Card({children, className}) {
  return <div className={cn('f-card-sm', className)}>{children}</div>;
}

function Segmented({options, value, onChange, label}) {
  return (
    <div className="f-seg" style={{gridTemplateColumns: `repeat(${options.length}, 1fr)`}} role="radiogroup" aria-label={label}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <button key={option.value} type="button" role="radio" aria-checked={selected} onClick={() => onChange(option.value)}>
            {selected && <motion.span layoutId={`seg-${label}`} className="f-seg-thumb" transition={{duration: 0.35, ease: easeBack}} />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Chip({selected, children, onClick}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} className="f-chip">
      {children}
    </button>
  );
}

function TypeSheet({open, value, onPick, onClose}) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-50 bg-ink/50" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} transition={{duration: 0.25}} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-label="Choose a type"
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[84dvh] w-full max-w-md overflow-y-auto rounded-t-[22px] border-[3px] border-b-0 border-ink bg-cream px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
            initial={{y: '100%'}}
            animate={{y: 0}}
            exit={{y: '100%'}}
            transition={{duration: 0.4, ease}}
          >
            <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-ink" />
            {groups.map(group => {
              const colour = toneOfGroup(group.id);
              return (
                <section key={group.id} className="mb-6">
                  <Label>{group.label}</Label>
                  <div className="grid grid-cols-3 gap-3">
                    {categories.filter(option => option.group === group.id).map(option => {
                      const Icon = option.icon;
                      const selected = option.id === value;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => onPick(option.id)}
                          aria-pressed={selected}
                          className={cn('f-card-sm f-press flex min-h-[96px] flex-col items-start justify-between gap-2 p-2.5 text-left', selected ? 'bg-yellow' : 'bg-paper')}
                        >
                          <span className={cn('f-tile-ic is-sm', colour.bg, colour.fg)}><Icon aria-hidden="true" /></span>
                          <span className="font-display text-[13px] leading-tight font-bold">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function ActionRow({icon: Icon, children, meta, onClick, destructive, tile = 'bg-cream'}) {
  return (
    <button type="button" onClick={onClick} className={cn('f-row f-row-btn', destructive && 'text-red')}>
      <span className={cn('f-tile-ic is-sm', destructive ? 'bg-urgent-tint' : tile)}><Icon aria-hidden="true" /></span>
      <span className="f-row-title flex-1">{children}</span>
      {meta && <span className="text-[14px] font-semibold text-ink-soft">{meta}</span>}
      {!destructive && <ChevronRight className="f-chev size-5" aria-hidden="true" />}
    </button>
  );
}

// Shown above a freshly scanned notice: what was read, and a nudge to check it against the paper.
function ScanNote({scan}) {
  if (scan.failed) {
    return (
      <p role="status" className="f-card-sm mt-7 bg-yellow px-4 py-3 text-[15px] font-semibold">
        We couldn’t read this photo. Fill in the details from the notice, or try another photo in better light.
      </p>
    );
  }
  const lines = [
    scan.discount?.amount && `${formatMoney(scan.discount.amount)} if paid by ${displayDate(scan.discount.due)}`,
    scan.full?.amount && `${formatMoney(scan.full.amount)}${scan.full.due ? ` by ${displayDate(scan.full.due)}` : ''}`,
  ].filter(Boolean);
  return (
    <div role="status" className="f-card-sm mt-7 bg-blue px-4 py-3">
      <p className="font-display text-[16px] font-bold">Read from your photo{scan.issuer ? `: ${scan.issuer}` : ''}</p>
      {lines.length > 0 && <p className="mt-1 text-[15px] font-semibold">{lines.join(' · ')}</p>}
      <p className="mt-1 text-[14px] font-semibold">Check every detail against the notice before you save.</p>
    </div>
  );
}

export function ItemEditor({account, item, photo, onBack, onSave, onDone, onDelete, onPay, onBook, onOpenDoc}) {
  const existing = item.index !== undefined;
  const [categoryId, setCategoryId] = useState(item.category);
  const [car, setCar] = useState(Number(item.car) || 0);
  const [due, setDue] = useState(item.due || '');
  const [repeat, setRepeat] = useState(Number(item.repeat ?? categoryOf(item.category).repeat ?? 0));
  const [amount, setAmount] = useState(item.amount ?? '');
  const [detail, setDetail] = useState(item.detail || '');
  const [title, setTitle] = useState(item.title || '');
  const [nextAction, setNextAction] = useState(item.nextAction || '');
  const [status, setStatus] = useState(item.status || 'open');
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState('');
  const dateRef = useRef(null);
  const category = categoryOf(categoryId);
  const Icon = category.icon;
  const colour = toneOfGroup(category.group);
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
    onSave({category: categoryId, car, due, repeat: notice ? 0 : repeat, amount, detail, title: title.trim(), nextAction: notice ? nextAction : '', ...(notice && {status})});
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
  const links = item.done ? [] : payLinksFor({...item, category: categoryId});

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-cream">
      <div className={cn('f-band mx-5 mt-[max(env(safe-area-inset-top),0.75rem)] px-4 pt-3 pb-5', colour.bg === 'bg-purple' || colour.bg === 'bg-red-bright' ? 'bg-orange' : colour.bg)}>
        <header className="flex h-14 items-center justify-between">
          <button type="button" onClick={onBack} aria-label="Close" className="f-btn f-btn-secondary f-btn-icon">
            <X aria-hidden="true" />
          </button>
          <span className="f-eyebrow">{existing ? 'Edit reminder' : notice ? 'New notice' : 'New reminder'}</span>
          <span className="w-[46px]" />
        </header>

        <motion.div className="mt-6 flex items-center gap-4" initial={{opacity: 0, y: 12}} animate={{opacity: 1, y: 0}} transition={{duration: 0.45, ease: easeBack}}>
          <motion.span
            className={cn('f-tile-ic is-lg', colour.bg, colour.fg)}
            initial={{rotate: 20, scale: 0.6}}
            animate={{rotate: -5, scale: 1}}
            transition={{duration: 0.42, ease: [0.3, 1.5, 0.6, 1], delay: 0.1}}
          >
            <Icon aria-hidden="true" />
          </motion.span>
          <div className="min-w-0 flex-1">
            <button type="button" onClick={() => setSheet(true)} className="group flex max-w-full cursor-pointer items-center gap-1.5 text-left">
              <span className="f-h1 truncate text-[1.5rem]">{category.custom && title ? title : category.label}</span>
              <span className="grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-paper transition-transform duration-200 group-hover:translate-y-0.5"><ChevronDown className="size-4" aria-hidden="true" /></span>
            </button>
            <div className="relative mt-3 inline-flex">
              <Plate reg={account.cars[car]?.reg || ''} />
              {account.cars.length > 1 && (
                <select aria-label="Vehicle" value={car} onChange={event => setCar(Number(event.target.value))} className="absolute inset-0 cursor-pointer opacity-0">
                  {account.cars.map((entry, i) => <option key={entry.reg} value={i}>{entry.reg}</option>)}
                </select>
              )}
            </div>
          </div>
        </motion.div>

        {item.done && (
          <p className="f-stamp mt-6">
            <b>{item.payment ? 'Paid' : 'Done'}</b>
            {item.payment ? `${formatMoney(item.payment.total)} on ${paidOn(item.payment)}` : displayDate(item.lastDone || item.due)}
          </p>
        )}
      </div>

      <main className="flex-1 px-5 pt-2 pb-40">
        <motion.div initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{duration: 0.5, ease, delay: 0.1}}>
          {item.scan && item.index === undefined && <ScanNote scan={item.scan} />}
          {photo && <img className="f-card-sm mt-7 max-h-60 w-full bg-paper object-contain" src={photo} alt="Photo of the notice" />}

          {category.custom && (
            <section className="mt-8">
              <Label>Name</Label>
              <Card>
                <input value={title} onChange={event => { setTitle(event.target.value); setError(''); }} maxLength={60} placeholder="What needs doing?" className="h-16 w-full rounded-[11px] bg-transparent px-4 text-[18px] font-semibold outline-none placeholder:font-medium placeholder:text-ink/45" />
              </Card>
            </section>
          )}

          {/* When */}
          <section className="mt-8">
            <Label>{notice ? 'Deadline' : category.group === 'payments' ? 'Next payment' : category.group === 'legal' ? 'Renewal date' : 'Due'}</Label>
            <Card className={cn('p-4', error === 'Choose a date.' && 'bg-urgent-tint')}>
              <button type="button" onClick={openPicker} className="flex w-full cursor-pointer items-center gap-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-display text-[1.5rem] leading-tight font-bold tracking-[-0.02em]', !due && 'text-ink/50')}>
                    {due ? longDate(due) : 'Choose a date'}
                  </span>
                  {due && <span className="f-pill pill-soon mt-2">{relativeDays(due)}</span>}
                </span>
                <span className="f-tile-ic bg-yellow"><CalendarDays aria-hidden="true" /></span>
              </button>
              <input
                ref={dateRef}
                type="date"
                value={due}
                onChange={event => { setDue(event.target.value); setError(''); }}
                aria-label="Date"
                tabIndex={-1}
                className="pointer-events-none absolute h-px w-px opacity-0"
              />
              <div className="-mx-4 mt-4 -mb-4 flex gap-2.5 overflow-x-auto border-t-[2.5px] border-ink px-4 pt-4 pb-4 [scrollbar-width:none]">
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
                <div className="mt-4 flex flex-wrap gap-2.5">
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
              <Card className="flex items-baseline gap-1 px-4 py-3">
                <span className={cn('font-display text-[2.25rem] font-bold tracking-[-0.03em]', amount === '' ? 'text-ink/40' : 'text-ink')}>£</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder="0.00"
                  aria-label="Amount in pounds"
                  className="w-full min-w-0 bg-transparent font-display text-[2.25rem] font-bold tracking-[-0.03em] tabular-nums outline-none placeholder:text-ink/35 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
              </Card>
            </section>
          )}

          {/* Next step for notices */}
          {notice && (
            <section className="mt-6">
              <Label>Next step</Label>
              <div className="flex flex-wrap gap-2.5">
                {nextActions.map(option => {
                  const value = option === 'Review notice' ? '' : option;
                  return <Chip key={option} selected={nextAction === value} onClick={() => setNextAction(value)}>{option}</Chip>;
                })}
              </div>
            </section>
          )}

          {/* Where a ticket is up to */}
          {notice && existing && (
            <section className="mt-6">
              <Label>Status</Label>
              <div className="flex flex-wrap gap-2.5">
                {noticeStatuses.map(option => <Chip key={option.id} selected={status === option.id} onClick={() => setStatus(option.id)}>{option.label}</Chip>)}
              </div>
              {closesNotice(status) && !item.done && <p className="mt-3 text-[14px] font-semibold">Saving closes this ticket.</p>}
            </section>
          )}

          {/* Official places to pay or check */}
          {links.length > 0 && (
            <section className="mt-6">
              <Label>{category.group === 'fines' ? 'Pay or challenge it yourself' : 'Official site'}</Label>
              <Card className="overflow-hidden [&>*+*]:border-t-[2.5px] [&>*+*]:border-ink">
                {links.map(link => (
                  <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="f-row f-row-btn">
                    <span className="f-tile-ic is-sm bg-blue"><ExternalLink aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="f-row-title">{link.label}</span>
                      {link.note && <span className="f-row-meta">{link.note}</span>}
                    </span>
                  </a>
                ))}
              </Card>
            </section>
          )}

          {item.docId && onOpenDoc && (
            <section className="mt-6">
              <Card className="overflow-hidden">
                <ActionRow icon={FileImage} tile="bg-blue" onClick={() => onOpenDoc(car, item.docId)}>Photo of the notice</ActionRow>
              </Card>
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
                className="block w-full resize-none rounded-[11px] bg-transparent px-4 py-4 text-[16px] leading-relaxed font-semibold outline-none placeholder:font-medium placeholder:text-ink/45 [field-sizing:content]"
              />
            </Card>
          </section>

          {/* Actions on an existing item */}
          {existing && (
            <section className="mt-8">
              <Card className="overflow-hidden [&>*+*]:border-t-[2.5px] [&>*+*]:border-ink">
                {canBook && <ActionRow icon={CalendarCheck} tile="bg-blue" onClick={() => onBook({car, types: [categoryId]})}>Book it in</ActionRow>}
                {!item.done && (
                  <ActionRow icon={Check} tile="bg-green" meta={nextDue ? `Next ${displayDate(nextDue)}` : undefined} onClick={() => onDone(item.index)}>
                    {category.action || 'Mark done'}
                  </ActionRow>
                )}
                {!item.done && item.due && (
                  <ActionRow icon={CalendarPlus} tile="bg-yellow" onClick={() => exportIcs([item], account, itemTitle(item)).catch(() => {})}>Add to calendar</ActionRow>
                )}
                <ActionRow icon={Trash2} destructive onClick={() => { if (window.confirm('Delete this reminder?')) onDelete(item.index); }}>Delete</ActionRow>
              </Card>
            </section>
          )}
        </motion.div>
      </main>

      {/* Sticky footer */}
      <footer className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md bg-gradient-to-t from-cream from-70% to-transparent px-5 pt-8 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {error && <p role="alert" className="f-error mb-3 justify-center">{error}</p>}
        {canPay ? (
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <PrimaryButton type="button" onClick={() => onPay(item)}>
              <CreditCard aria-hidden="true" />
              Pay {amount ? formatMoney(amount) : 'now'}
            </PrimaryButton>
            <button type="button" onClick={save} className="f-btn f-btn-secondary">Save</button>
          </div>
        ) : (
          <PrimaryButton type="button" onClick={save}>{existing ? 'Save changes' : notice ? 'Save notice' : 'Save reminder'}</PrimaryButton>
        )}
      </footer>

      <TypeSheet open={sheet} value={categoryId} onPick={pickType} onClose={() => setSheet(false)} />
    </div>
  );
}
