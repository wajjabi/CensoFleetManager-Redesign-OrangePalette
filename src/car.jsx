import {useEffect, useRef, useState} from 'react';
import {CalendarDays, Camera, Check, ChevronsUpDown, CircleDot, FileImage, Gauge, RefreshCw, FileText, FolderOpen, Plus, Trash2, Upload} from 'lucide-react';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {AddRow, Field, List, PageHeader, Plate, Row, Section, SectionAction, selectClass} from '@/components/parts';
import {categories, categoryOf, documentTypes, groups, itemTitle} from '@/lib/categories';
import {loadFile} from '@/lib/files';
import {annualMiles, formatMiles, treadOf} from '@/lib/tyres';
import {SetupCard} from '@/setup';
import {dateIn, daysUntil, displayDate, formatMoney, formatReg, relativeDays} from '@/lib/store';
import {cn} from '@/lib/utils';

const shortRepeat = months => ({1: 'monthly', 12: 'yearly'}[months] || `every ${months} months`);
export const toneFor = due => {
  const days = daysUntil(due);
  return days === null ? undefined : days < 0 ? 'urgent' : days <= 14 ? 'soon' : undefined;
};
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
export const activeItems = account => account.reminders.map((item, index) => ({...item, index})).filter(item => !item.done).sort(byDue);
export const monthlyTotal = items => items.filter(item => Number(item.repeat) === 1 && item.amount).reduce((sum, item) => sum + Number(item.amount), 0);

export function ItemRow({item, account, showCar, onOpen}) {
  const category = categoryOf(item.category);
  const tone = toneFor(item.due);
  const bits = [
    showCar && formatReg(account.cars[item.car]?.reg || ''),
    category.notice ? `${item.nextAction || 'Review notice'} by ${displayDate(item.due)}` : displayDate(item.due),
    formatMoney(item.amount),
    Number(item.repeat) > 0 && shortRepeat(Number(item.repeat)),
  ].filter(Boolean);
  return (
    <Row
      icon={category.icon}
      tone={tone}
      title={itemTitle(item)}
      meta={bits.join(' · ')}
      trailing={(
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={cn('text-[13px] tabular-nums', tone === 'urgent' ? 'font-medium text-destructive' : tone === 'soon' ? 'text-amber-300' : 'text-muted-foreground')}>{relativeDays(item.due)}</span>
          {item.source?.startsWith('demo') && <Badge variant="secondary" className="text-[10px]">Sample</Badge>}
        </span>
      )}
      onClick={() => onOpen(item)}
    />
  );
}

function Stat({label, value, tone}) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3.5 py-3">
      <div className={cn('text-[1.375rem] leading-tight font-semibold tabular-nums', tone === 'urgent' && 'text-destructive', tone === 'soon' && 'text-amber-300')}>{value}</div>
      <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{label}</div>
    </div>
  );
}

function Chips({items, onPick}) {
  if (!items.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {items.map(category => (
        <button
          key={category.id}
          type="button"
          onClick={() => onPick(category.id)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <Plus className="size-3.5" aria-hidden="true" />{category.label}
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
  return url ? <img src={url} alt="Tyre" className="size-10 shrink-0 rounded-lg object-cover" /> : null;
}

function TyresSection({car, items, onUpdate, onOpen}) {
  const change = items.find(item => item.category === 'Tyre change');
  const tread = treadOf(car.tyres?.tread);
  const miles = annualMiles(car.mileage);
  const known = tread || miles || car.tyres?.photo;
  return (
    <Section title="Tyres" action={known && <SectionAction icon={RefreshCw} onClick={onUpdate}>Update</SectionAction>}>
      <List>
        {known ? (
          <>
            <Row
              icon={CircleDot}
              tone={toneFor(change?.due)}
              title={tread ? tread.label : 'Tread not checked'}
              meta={[miles && formatMiles(miles), car.tyres?.checked && `Checked ${displayDate(car.tyres.checked)}`].filter(Boolean).join(' · ') || 'Add your mileage for an estimate'}
              trailing={car.tyres?.photo && <TyrePhoto id={car.tyres.photo} />}
            />
            {change && <ItemRow item={change} account={{cars: [car]}} onOpen={onOpen} />}
            {!change && tread && !miles && <AddRow icon={Gauge} onClick={onUpdate}>Add mileage to estimate a change date</AddRow>}
          </>
        ) : <AddRow icon={CircleDot} onClick={onUpdate}>Check your tyres</AddRow>}
      </List>
    </Section>
  );
}

export function CarPage({account, carIndex, go, openItem, newItem, openDocs, openSetup, bookings}) {
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const done = account.reminders.map((item, index) => ({...item, index}))
    .filter(item => item.car === carIndex && item.done).slice(-5).reverse();
  const docs = (account.documents || []).filter(doc => doc.car === carIndex);
  const overdue = items.filter(item => daysUntil(item.due) < 0).length;
  const soon = items.filter(item => { const days = daysUntil(item.due); return days !== null && days >= 0 && days <= 30; }).length;
  const monthly = monthlyTotal(items);
  const tracked = new Set(items.map(item => item.category));
  const finesDone = account.reminders.filter(item => item.car === carIndex && item.done && categoryOf(item.category).group === 'fines');

  if (!car) return null;
  return (
    <>
      <PageHeader onBack={() => go('dashboard')} backLabel="Home" title="Everything for this car">
        <Plate reg={car.reg} className="mt-4 h-11 [&>span:last-child]:px-3.5 [&>span:last-child]:text-[22px]" />
      </PageHeader>

      <SetupCard car={car} onOpen={() => openSetup(carIndex)} />

      <div className="mt-6 grid grid-cols-3 gap-2.5">
        <Stat label="Overdue" value={overdue} tone={overdue ? 'urgent' : undefined} />
        <Stat label="Due in 30 days" value={soon} tone={soon ? 'soon' : undefined} />
        <Stat label="Monthly payments" value={formatMoney(monthly) || '£0'} />
      </div>

      {groups.filter(group => group.id !== 'other' || items.some(item => categoryOf(item.category).group === 'other')).map(group => {
        // Tyre changes live in the Tyres section.
        const groupItems = items.filter(item => categoryOf(item.category).group === group.id && item.category !== 'Tyre change');
        const missing = group.id === 'fines'
          ? categories.filter(category => category.group === 'fines')
          : categories.filter(category => category.group === group.id && !category.custom && !tracked.has(category.id) && category.id !== 'Tyre change');
        const handled = group.id === 'fines' ? finesDone : [];
        const handledTotal = handled.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        return (
          <Section key={group.id} title={group.label} action={<SectionAction icon={Plus} onClick={() => newItem({car: carIndex, group: group.id})}>Add</SectionAction>}>
            {(groupItems.length > 0 || group.id === 'fines') && (
              <List>
                {groupItems.map(item => <ItemRow key={item.index} item={item} account={account} onOpen={openItem} />)}
                {group.id === 'fines' && <AddRow icon={Camera} onClick={() => go('scan')}>Scan a ticket or notice</AddRow>}
              </List>
            )}
            {!groupItems.length && group.id !== 'fines' && <p className="text-[15px] text-muted-foreground">Nothing tracked yet.</p>}
            {handled.length > 0 && (
              <p className="mt-3 px-1 text-[13px] text-muted-foreground">
                {handled.length} handled{handledTotal ? ` · ${formatMoney(handledTotal)} paid` : ''}
              </p>
            )}
            <Chips items={missing} onPick={category => newItem({car: carIndex, category})} />
          </Section>
        );
      })}

      <TyresSection car={car} items={items} onUpdate={() => openSetup(carIndex, ['mileage', 'tyres'])} onOpen={openItem} />

      {bookings}

      <Section title="Something else?">
        <List>
          <AddRow icon={Plus} onClick={() => newItem({car: carIndex, category: 'Other'})}>Add your own reminder</AddRow>
        </List>
      </Section>

      <Section title="Documents" action={docs.length > 0 && <SectionAction icon={FolderOpen} onClick={() => openDocs(carIndex)}>View all</SectionAction>}>
        <List>
          {docs.slice(-3).reverse().map(doc => (
            <Row key={doc.id} icon={doc.mime?.startsWith('image/') ? FileImage : FileText} title={doc.type} meta={`${doc.name} · ${displayDate(doc.added)}`} onClick={() => openDocs(carIndex, doc.id)} />
          ))}
          <AddRow icon={Upload} onClick={() => openDocs(carIndex)}>{docs.length ? 'Add a document' : 'Store V5C, insurance, MOT and more'}</AddRow>
        </List>
      </Section>

      {done.length > 0 && (
        <Section title="Recently completed">
          <List>
            {done.map(item => (
              <Row key={item.index} icon={Check} title={itemTitle(item)} meta={`Done ${displayDate(item.lastDone || item.due)}`} onClick={() => openItem(item)} />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}


export function FormRow({label, htmlFor, children, onClick}) {
  return (
    <div
      onClick={onClick}
      className={cn('relative flex min-h-14 items-center gap-4 px-4', onClick && 'cursor-pointer transition-colors duration-200 hover:bg-white/[0.03] active:bg-white/[0.05]')}
    >
      <label htmlFor={htmlFor} className="shrink-0 text-[15px]">{label}</label>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-right text-[15px] text-muted-foreground">{children}</div>
    </div>
  );
}

// A native select laid invisibly over a styled value, so phones get their own picker.
export function SelectRow({label, id, display, value, onChange, name, children}) {
  return (
    <FormRow label={label} htmlFor={id}>
      <span className="truncate">{display}</span>
      <ChevronsUpDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      <select id={id} name={name} value={value} onChange={onChange} className="absolute inset-0 cursor-pointer opacity-0">{children}</select>
    </FormRow>
  );
}

export const inlineInput = 'w-full min-w-0 bg-transparent text-right text-[15px] text-foreground outline-none placeholder:text-muted-foreground/60';

export function DateRow({label, id, value, onChange, error, placeholder = 'Choose'}) {
  const ref = useRef(null);
  const open = () => { try { ref.current.showPicker(); } catch { ref.current.focus(); } };
  return (
    <FormRow label={label} htmlFor={id} onClick={open}>
      <span className={cn('truncate', value ? 'text-foreground' : error ? 'text-destructive' : '')}>{value ? displayDate(value) : placeholder}</span>
      <CalendarDays className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      <input
        ref={ref}
        id={id}
        type="date"
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        className="pointer-events-none absolute right-4 bottom-0 h-px w-px opacity-0 [color-scheme:dark]"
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
      <PageHeader onBack={() => go('car')} backLabel={formatReg(car?.reg || '')} title="Documents" />

      <div className="mt-8 grid gap-3">
        <Field label="Document type" htmlFor="docType">
          <select id="docType" value={type} onChange={event => setType(event.target.value)} className={selectClass}>
            {documentTypes.map(option => <option key={option}>{option}</option>)}
          </select>
        </Field>
        <label className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-[13px] border border-dashed border-white/20 bg-card text-[15px] font-medium transition-colors duration-200 hover:border-white/35 focus-within:ring-[3px] focus-within:ring-ring/60">
          <Upload className="size-4" aria-hidden="true" />Take a photo or choose a file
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
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>

      {viewing && (
        <div ref={viewerRef} className="mt-8 scroll-mt-4 overflow-hidden rounded-2xl border border-border bg-card">
          {viewing.doc.mime?.startsWith('image/')
            ? <img src={viewing.url} alt={viewing.doc.type} className="max-h-[60vh] w-full object-contain" />
            : <div className="flex flex-col items-center gap-2 px-4 py-8 text-center"><FileText className="size-8 text-muted-foreground" aria-hidden="true" /><span className="text-[15px] font-medium">{viewing.doc.name}</span></div>}
          <div className="flex gap-2 border-t border-border p-2">
            <Button asChild variant="ghost" className="h-11 flex-1 rounded-xl"><a href={viewing.url} download={viewing.doc.name}>Download</a></Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11 flex-1 rounded-xl text-destructive hover:text-destructive"
              onClick={() => { if (window.confirm('Delete this document?')) { onDelete(viewing.doc.id); setViewing(null); } }}
            >
              <Trash2 className="size-4" aria-hidden="true" />Delete
            </Button>
            <Button type="button" variant="ghost" className="h-11 flex-1 rounded-xl" onClick={() => setViewing(null)}>Close</Button>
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
