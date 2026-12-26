import {useEffect, useRef, useState} from 'react';
import {AlertTriangle, Banknote, CalendarDays, CarFront, ClipboardCheck, Camera, Check, Shapes, ShieldCheck, Ticket, Wrench, ChevronsUpDown, CircleDot, Download, FileImage, FileText, FolderOpen, Gauge, Plus, RefreshCw, Trash2, Upload, X} from 'lucide-react';
import {AddRow, Disclosure, Field, List, PageHeader, Plate, Row, Section, selectClass} from '@/components/parts';
import {groupTone, pillFor, toneOfGroup} from '@/lib/theme';
import {categories, categoryOf, documentTypes, groups, itemTitle} from '@/lib/categories';
import {loadFile} from '@/lib/files';
import {annualMiles, formatMiles, treadOf} from '@/lib/tyres';
import {SetupCard} from '@/setup';
import {describeVehicle} from '@/lib/vehicles';
import {dateIn, daysUntil, displayDate, formatMoney, formatReg, relativeDays} from '@/lib/store';
import {cn} from '@/lib/utils';

const groupIcon = {fines: Ticket, legal: ShieldCheck, payments: Banknote, upkeep: Wrench, other: Shapes};

const shortRepeat = months => ({1: 'monthly', 12: 'yearly'}[months] || `every ${months} months`);
export const toneFor = due => {
  const days = daysUntil(due);
  return days === null ? undefined : days < 0 ? 'urgent' : days <= 14 ? 'soon' : undefined;
};
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
export const activeItems = account => account.reminders.map((item, index) => ({...item, index})).filter(item => !item.done).sort(byDue);
// Every time something was done on this car, newest first: rolled-forward repeats keep a history list,
// one-off items (and older data without history) count once from lastDone.
export function historyOf(account, carIndex) {
  const entries = [];
  account.reminders.forEach((item, index) => {
    if (item.car !== carIndex) return;
    const logged = item.history || [];
    logged.forEach(entry => entries.push({index, item, date: entry.date, amount: entry.amount, paid: entry.paid}));
    if (item.done && item.lastDone && !logged.some(entry => entry.date === item.lastDone)) entries.push({index, item, date: item.lastDone, amount: item.payment?.total ?? item.amount, paid: Boolean(item.payment)});
  });
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}
export const monthlyTotal = items => items.filter(item => Number(item.repeat) === 1 && item.amount).reduce((sum, item) => sum + Number(item.amount), 0);

export function ItemRow({item, account, showCar, onOpen}) {
  const category = categoryOf(item.category);
  const tone = toneFor(item.due);
  const bits = [
    showCar && formatReg(account.cars[item.car]?.reg || ''),
    category.notice ? `${item.nextAction || 'Review notice'} by ${displayDate(item.due)}` : displayDate(item.due),
    formatMoney(item.amount),
    item.source?.startsWith('demo') && 'Sample',
    Number(item.repeat) > 0 && shortRepeat(Number(item.repeat)),
  ].filter(Boolean);
  const colour = toneOfGroup(category.group);
  return (
    <Row
      icon={category.icon}
      iconBg={colour.bg}
      iconFg={colour.fg}
      title={itemTitle(item)}
      meta={bits.join(' · ')}
      trailing={(
        <span className={cn('f-pill shrink-0', pillFor(tone))}>{relativeDays(item.due)}</span>
      )}
      onClick={() => onOpen(item)}
    />
  );
}

function Stat({label, value, bg = 'bg-paper', fg = 'text-ink'}) {
  return (
    <div className={cn('f-card-sm px-3 py-3', bg, fg)}>
      <div className="font-display text-[1.75rem] leading-none font-bold tracking-[-0.02em] tabular-nums">{value}</div>
      <div className="mt-2 font-display text-[13px] leading-tight font-bold">{label}</div>
    </div>
  );
}

function Chips({items, onPick}) {
  if (!items.length) return null;
  return (
    <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1.5 [scrollbar-width:none]">
      {items.map(category => (
        <button key={category.id} type="button" onClick={() => onPick(category.id)} className="f-chip min-h-10 text-[14px]">
          <Plus aria-hidden="true" />{category.label}
        </button>
      ))}
    </div>
  );
}

function TyrePhoto({id}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let made = '';
    loadFile(id).then(blob => { if (blob) { made = URL.createObjectURL(blob); setUrl(made); } }).catch(() => {});
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [id]);
  return url ? <img src={url} alt="Tyre" className="size-11 shrink-0 rounded-lg border-[2.5px] border-ink object-cover" /> : null;
}

function TyresSection({car, items, onUpdate, onOpen}) {
  const change = items.find(item => item.category === 'Tyre change');
  const tread = treadOf(car.tyres?.tread);
  const miles = annualMiles(car.mileage);
  const known = tread || miles || car.tyres?.photo;
  return (
    <Disclosure
      icon={CircleDot}
      iconBg="bg-green"
      title="Tyres"
      summary={change ? `Change ${relativeDays(change.due).toLowerCase()}` : tread ? tread.label : 'Not checked yet'}
    >
      <List>
        {known ? (
          <>
            <Row
              icon={CircleDot}
              iconBg="bg-green"
              title={tread ? tread.label : 'Tread not checked'}
              meta={[miles && formatMiles(miles), car.tyres?.checked && `Checked ${displayDate(car.tyres.checked)}`].filter(Boolean).join(' · ') || 'Add your mileage for an estimate'}
              trailing={car.tyres?.photo && <TyrePhoto id={car.tyres.photo} />}
            />
            {change && <ItemRow item={change} account={{cars: [car]}} onOpen={onOpen} />}
            {!change && tread && !miles && <AddRow icon={Gauge} onClick={onUpdate}>Add mileage to estimate a change date</AddRow>}
          </>
        ) : <AddRow icon={CircleDot} onClick={onUpdate}>Check your tyres</AddRow>}
        {known && <AddRow icon={RefreshCw} onClick={onUpdate}>Update tread or mileage</AddRow>}
      </List>
    </Disclosure>
  );
}

export function CarPage({account, carIndex, go, openItem, newItem, openDocs, openSetup, onRefresh, bookings}) {
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const history = historyOf(account, carIndex);
  const [allHistory, setAllHistory] = useState(false);
  const spent = history.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);
  const docs = (account.documents || []).filter(doc => doc.car === carIndex);
  const overdue = items.filter(item => daysUntil(item.due) < 0).length;
  const soon = items.filter(item => { const days = daysUntil(item.due); return days !== null && days >= 0 && days <= 30; }).length;
  const monthly = monthlyTotal(items);
  const tracked = new Set(items.map(item => item.category));
  const finesDone = account.reminders.filter(item => item.car === carIndex && item.done && categoryOf(item.category).group === 'fines');

  if (!car) return null;
  return (
    <>
      <PageHeader
        onBack={() => go('dashboard')}
        backLabel="Home"
        tone="yellow"
        title="Everything for this car"
        description="Every date, charge, booking and document for this car. Tap a section to open it."
      >
        <Plate reg={car.reg} size="lg" className="mt-4" />
        {car.details && <p className="mt-3 text-[16px] font-bold">{describeVehicle(car.details)}</p>}
        <SetupCard car={car} onOpen={() => openSetup(carIndex)} className="mt-4" />
      </PageHeader>

      <div className="mt-5 grid grid-cols-3 gap-3">
        <Stat label="Overdue" value={overdue} bg={overdue ? 'bg-red' : 'bg-paper'} fg={overdue ? 'text-white' : 'text-ink'} />
        <Stat label="Due in 30 days" value={soon} bg={soon ? 'bg-yellow' : 'bg-paper'} />
        <Stat label="Monthly" value={formatMoney(monthly) || '£0'} bg="bg-purple" fg="text-white" />
      </div>

      <div className="mt-5">
        {groups.filter(group => group.id !== 'other' || items.some(item => categoryOf(item.category).group === 'other')).map((group, n) => {
          // Tyre changes live in the Tyres section.
          const groupItems = items.filter(item => categoryOf(item.category).group === group.id && item.category !== 'Tyre change');
          const missing = group.id === 'fines'
            ? categories.filter(category => category.group === 'fines')
            : categories.filter(category => category.group === group.id && !category.custom && !tracked.has(category.id) && category.id !== 'Tyre change');
          const handled = group.id === 'fines' ? finesDone : [];
          const handledTotal = handled.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
          const first = groupItems.slice().sort((a, b) => (daysUntil(a.due) ?? 9999) - (daysUntil(b.due) ?? 9999))[0];
          const firstTone = first ? toneFor(first.due) : null;
          const colour = groupTone[group.id];
          return (
            <Disclosure
              key={group.id}
              className={n === 0 ? 'mt-0' : undefined}
              icon={groupIcon[group.id]}
              iconBg={colour.bg}
              iconFg={colour.fg}
              title={group.label}
              summary={groupItems.length ? `${groupItems.length} tracked${first.due ? ` · next ${relativeDays(first.due).toLowerCase()}` : ''}` : group.id === 'fines' ? 'No open tickets' : 'Nothing tracked yet'}
              badge={(firstTone === 'urgent' || firstTone === 'soon') && <span className={cn('f-pill shrink-0', pillFor(firstTone))}>{firstTone === 'urgent' ? 'Now' : 'Soon'}</span>}
              defaultOpen={firstTone === 'urgent' || firstTone === 'soon'}
            >
              {(groupItems.length > 0 || group.id === 'fines') && (
                <List>
                  {groupItems.map(item => <ItemRow key={item.index} item={item} account={account} onOpen={openItem} />)}
                  {group.id === 'fines' && <AddRow icon={Camera} onClick={() => go('scan')}>Scan a ticket or notice</AddRow>}
                </List>
              )}
              {handled.length > 0 && (
                <p className="mt-3 flex items-center gap-2 text-[15px] font-semibold">
                  <span className="f-pill pill-done"><Check aria-hidden="true" />Handled</span>
                  {handled.length}{handledTotal ? ` · ${formatMoney(handledTotal)} paid` : ''}
                </p>
              )}
              <Chips items={missing} onPick={category => newItem({car: carIndex, category})} />
            </Disclosure>
          );
        })}

        {car.details && <VehicleRecord details={car.details} onRefresh={onRefresh} />}

        <TyresSection car={car} items={items} onUpdate={() => openSetup(carIndex, ['mileage', 'tyres'])} onOpen={openItem} />

        {bookings}

        <Disclosure
          icon={FolderOpen}
          iconBg="bg-blue"
          title="Documents"
          summary={docs.length ? `${docs.length} stored · latest ${docs[docs.length - 1].type}` : 'Store V5C, insurance, MOT and more'}
        >
          <List>
            {docs.slice(-3).reverse().map(doc => (
              <Row key={doc.id} icon={doc.mime?.startsWith('image/') ? FileImage : FileText} iconBg="bg-blue" title={doc.type} meta={`${doc.name} · ${displayDate(doc.added)}`} onClick={() => openDocs(carIndex, doc.id)} />
            ))}
            <AddRow icon={Upload} onClick={() => openDocs(carIndex)}>{docs.length ? 'All documents' : 'Add a document'}</AddRow>
          </List>
        </Disclosure>

        {history.length > 0 && (
          <Disclosure icon={Check} iconBg="bg-green" title="History" summary={`${history.length} done${spent ? ` · ${formatMoney(spent)} recorded` : ''} · latest ${itemTitle(history[0].item)}`}>
            <List>
              {(allHistory ? history : history.slice(0, 8)).map(entry => {
                const category = categoryOf(entry.item.category);
                return (
                  <Row key={`${entry.index}-${entry.date}`} icon={category.icon} iconBg="bg-green" title={itemTitle(entry.item)}
                    meta={[`${entry.paid ? 'Paid' : 'Done'} ${displayDate(entry.date)}`, formatMoney(entry.amount)].filter(Boolean).join(' · ')}
                    onClick={() => openItem({...entry.item, index: entry.index})} />
                );
              })}
            </List>
            {history.length > 8 && !allHistory && <button type="button" onClick={() => setAllHistory(true)} className="f-link mt-3 text-[14px]">Show all {history.length}</button>}
          </Disclosure>
        )}
      </div>

      <button type="button" onClick={() => newItem({car: carIndex, category: 'Other'})} className="f-btn f-btn-secondary f-btn-block mt-6">
        <Plus aria-hidden="true" />Add your own reminder
      </button>
    </>
  );
}


// What the DVLA and DVSA hold for this car: tax, MOT, recalls and the last MOT's advisories.
function VehicleRecord({details, onRefresh}) {
  const [busy, setBusy] = useState(false);
  const last = details.motTests?.[0];
  const notes = last ? [...last.failures.map(item => item.text), ...last.advisories] : [];
  const taxed = details.taxStatus === 'Taxed';
  const motOk = details.motStatus ? details.motStatus === 'Valid' : daysUntil(details.motDue) >= 0;
  const warning = details.recall || !taxed || !motOk;
  const facts = [details.fuel, details.engineCc && `${details.engineCc}cc`, details.firstRegistered && `registered ${new Intl.DateTimeFormat('en-GB', {month: 'short', year: 'numeric'}).format(new Date(`${details.firstRegistered.slice(0, 7)}-15T12:00`))}`].filter(Boolean);
  async function refresh() {
    setBusy(true);
    try { await onRefresh(); } finally { setBusy(false); }
  }
  return (
    <Disclosure
      icon={CarFront}
      iconBg="bg-cream"
      title="Vehicle record"
      summary={`${details.taxStatus || 'Tax unknown'} · MOT ${motOk ? 'valid' : 'not valid'}${details.recall ? ' · open recall' : ''}`}
      badge={warning && <span className="f-pill pill-urgent shrink-0"><AlertTriangle aria-hidden="true" />Check</span>}
    >
      <List>
        <Row icon={ShieldCheck} iconBg={taxed ? 'bg-green' : 'bg-red'} iconFg={taxed ? undefined : 'text-white'} title={`Road tax: ${details.taxStatus || 'unknown'}`} meta={details.taxDue ? `Due ${displayDate(details.taxDue)}` : 'No due date held'} />
        <Row icon={ClipboardCheck} iconBg={motOk ? 'bg-green' : 'bg-red'} iconFg={motOk ? undefined : 'text-white'} title={`MOT: ${motOk ? 'valid' : 'not valid'}`} meta={details.motDue ? `Expires ${displayDate(details.motDue)}` : 'No expiry date held'} />
        {details.recall && <Row icon={AlertTriangle} iconBg="bg-red" iconFg="text-white" title="Open safety recall" meta="A dealer will fix it free" />}
        {last && (
          <Row
            icon={Gauge}
            iconBg="bg-blue"
            title={`Last MOT: ${last.result === 'pass' ? 'passed' : last.result === 'fail' ? 'failed' : last.result}`}
            meta={[displayDate(last.date), last.mileage !== null && `${last.mileage.toLocaleString('en-GB')} ${last.unit === 'km' ? 'km' : 'miles'}`].filter(Boolean).join(' · ')}
          />
        )}
      </List>
      {notes.length > 0 && (
        <div className="mt-3">
          <p className="f-label">{last.failures.length ? 'Last MOT failures and advisories' : 'Last MOT advisories'}</p>
          <ul className="mt-2 grid gap-1.5 text-[15px] font-semibold">
            {last.failures.map(item => <li key={item.text} className="flex gap-2"><span className="f-pill pill-urgent shrink-0">{item.dangerous ? 'Dangerous' : 'Fail'}</span><span>{item.text}</span></li>)}
            {last.advisories.map(text => <li key={text} className="flex gap-2"><span className="f-pill pill-soon shrink-0">Advisory</span><span>{text}</span></li>)}
          </ul>
        </div>
      )}
      <p className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold text-ink-soft">
        <span>{[...facts, `checked ${displayDate(details.checked)}`].join(' · ')}</span>
        <button type="button" onClick={refresh} disabled={busy} className="f-link text-[14px] disabled:opacity-60">
          <RefreshCw className={cn('mr-1 inline size-4', busy && 'animate-spin')} aria-hidden="true" />Refresh
        </button>
      </p>
    </Disclosure>
  );
}

export function FormRow({label, htmlFor, children, onClick}) {
  return (
    <div
      onClick={onClick}
      className={cn('relative flex min-h-16 items-center gap-4 px-4', onClick && 'f-row-btn')}
    >
      <label htmlFor={htmlFor} className="shrink-0 font-display text-[16px] font-semibold">{label}</label>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right text-[16px] font-semibold">{children}</div>
    </div>
  );
}

// A native select laid invisibly over a styled value, so phones get their own picker.
export function SelectRow({label, id, display, value, onChange, name, children}) {
  return (
    <FormRow label={label} htmlFor={id}>
      <span className="truncate">{display}</span>
      <ChevronsUpDown className="size-5 shrink-0" aria-hidden="true" />
      <select id={id} name={name} value={value} onChange={onChange} className="absolute inset-0 cursor-pointer opacity-0">{children}</select>
    </FormRow>
  );
}

export const inlineInput = 'w-full min-w-0 bg-transparent text-right text-[16px] font-semibold text-ink outline-none placeholder:font-medium placeholder:text-ink/45';

export function DateRow({label, id, value, onChange, error, placeholder = 'Choose'}) {
  const ref = useRef(null);
  const open = () => { try { ref.current.showPicker(); } catch { ref.current.focus(); } };
  return (
    <FormRow label={label} htmlFor={id} onClick={open}>
      <span className={cn('truncate', !value && (error ? 'text-red' : 'text-ink/60'))}>{value ? displayDate(value) : placeholder}</span>
      <span className="f-tile-ic is-sm bg-yellow"><CalendarDays aria-hidden="true" /></span>
      <input
        ref={ref}
        id={id}
        type="date"
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        className="pointer-events-none absolute right-4 bottom-0 h-px w-px opacity-0"
        tabIndex={-1}
      />
    </FormRow>
  );
}

export function Documents({account, carIndex, focus, go, onAdd, onDelete}) {
  const car = account.cars[carIndex];
  const docs = (account.documents || []).filter(doc => doc.car === carIndex).slice().reverse();
  const [type, setType] = useState(documentTypes[0]);
  const [viewing, setViewing] = useState(null);
  const [error, setError] = useState('');
  const viewerRef = useRef(null);

  useEffect(() => {
    if (focus) view(docs.find(doc => doc.id === focus));
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (viewing?.url) URL.revokeObjectURL(viewing.url); }, [viewing]);

  async function view(doc) {
    if (!doc) return;
    try {
      const blob = await loadFile(doc.id);
      if (!blob) { setError('This file isn’t on this device any more.'); return; }
      setError('');
      setViewing({doc, url: URL.createObjectURL(blob)});
      requestAnimationFrame(() => viewerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'}));
    } catch {
      setError('Couldn’t open the file. Storage may be unavailable.');
    }
  }

  return (
    <>
      <PageHeader
        onBack={() => go('car')}
        backLabel={formatReg(car?.reg || '')}
        tone="blue"
        title="Documents"
        description="V5C, insurance, MOT certificates and receipts, kept on this phone."
      />

      <div className="mt-8 grid gap-4">
        <Field label="Document type" htmlFor="docType">
          <select id="docType" value={type} onChange={event => setType(event.target.value)} className={selectClass}>
            {documentTypes.map(option => <option key={option}>{option}</option>)}
          </select>
        </Field>
        <label className="f-btn f-btn-primary f-btn-block focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-ink">
          <Upload aria-hidden="true" />Take a photo or choose a file
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={async event => {
              const file = event.target.files[0];
              event.target.value = '';
              if (!file) return;
              setError(await onAdd({car: carIndex, type, file}) ? '' : 'Couldn’t save the file. Storage may be full or unavailable.');
            }}
          />
        </label>
        {error && <p role="alert" className="f-error">{error}</p>}
      </div>

      {viewing && (
        <div ref={viewerRef} className="f-card f-pop mt-8 scroll-mt-4 overflow-hidden">
          <div className="flex items-center gap-2 border-b-[3px] border-ink bg-blue px-4 py-3 font-display text-[16px] font-bold">{viewing.doc.type}</div>
          {viewing.doc.mime?.startsWith('image/')
            ? <img src={viewing.url} alt={viewing.doc.type} className="max-h-[60vh] w-full bg-cream object-contain" />
            : <div className="flex flex-col items-center gap-3 bg-cream px-4 py-10 text-center"><span className="f-tile-ic is-lg bg-paper"><FileText aria-hidden="true" /></span><span className="text-[16px] font-semibold">{viewing.doc.name}</span></div>}
          <div className="grid grid-cols-3 gap-2.5 border-t-[3px] border-ink p-3">
            <a href={viewing.url} download={viewing.doc.name} className="f-btn f-btn-secondary f-btn-sm"><Download aria-hidden="true" />Save</a>
            <button
              type="button"
              className="f-btn f-btn-danger f-btn-sm"
              onClick={() => { if (window.confirm('Delete this document?')) { onDelete(viewing.doc.id); setViewing(null); } }}
            >
              <Trash2 aria-hidden="true" />Delete
            </button>
            <button type="button" className="f-btn f-btn-secondary f-btn-sm" onClick={() => setViewing(null)}><X aria-hidden="true" />Close</button>
          </div>
        </div>
      )}

      <Section title={docs.length ? `${docs.length} ${docs.length === 1 ? 'document' : 'documents'}` : 'No documents yet'}>
        {docs.length > 0 && (
          <List>
            {docs.map(doc => (
              <Row
                key={doc.id}
                icon={doc.mime?.startsWith('image/') ? FileImage : FileText}
                iconBg="bg-blue"
                title={doc.type}
                meta={`${doc.name} · ${displayDate(doc.added)}`}
                onClick={() => view(doc)}
              />
            ))}
          </List>
        )}
      </Section>
    </>
  );
}

export const blankItem = ({car = 0, category, group}) => {
  const id = category || categories.find(option => option.group === group && !option.notice)?.id || 'Other';
  return {category: id, car, due: '', repeat: categoryOf(id).repeat ?? 0, amount: '', detail: '', nextAction: ''};
};
export const today = () => dateIn(0);
