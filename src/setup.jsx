import {useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowRight, Check, ChevronLeft, FileText, ImagePlus} from 'lucide-react';
import {List, Plate} from '@/components/parts';
import {DateRow, FormRow, inlineInput} from '@/car';
import {PrimaryButton, Wordmark, easeBack} from '@/flow';
import {addMonths, formatReg} from '@/lib/store';
import {annualMiles, estimateTyreChange, formatMiles, mileageUnits, treadOptions} from '@/lib/tyres';
import {cn} from '@/lib/utils';

function Choices({options, value, onChange}) {
  return (
    <List>
      {options.map(option => {
        const selected = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={selected}
            className={cn('f-row f-row-btn', selected && 'bg-yellow hover:bg-yellow')}
          >
            <span className="min-w-0 flex-1">
              <span className="f-row-title">{option.label}</span>
              {option.detail && <span className="f-row-meta">{option.detail}</span>}
            </span>
            <span className={cn('f-check is-radio', selected && 'is-on')}>
              {selected && <Check aria-hidden="true" />}
            </span>
          </button>
        );
      })}
    </List>
  );
}

function AmountRow({label = 'Monthly amount', value, onChange}) {
  return (
    <FormRow label={label} htmlFor="amount">
      <span className="font-display font-bold">£</span>
      <input id="amount" type="number" inputMode="decimal" min="0" step="0.01" value={value || ''} onChange={event => onChange(event.target.value)} placeholder="0.00" className={cn(inlineInput, 'w-auto min-w-14 flex-none tabular-nums [field-sizing:content]')} />
    </FormRow>
  );
}

function UploadRow({label, done, onFile, capture}) {
  return (
    <label className="f-row f-row-btn relative focus-within:bg-[#fff6d6]">
      <span className={cn('f-tile-ic is-sm', done ? 'bg-green' : 'bg-blue')}><FileText aria-hidden="true" /></span>
      <span className="f-row-title flex-1">{label}</span>
      {done
        ? <span className="f-pill pill-done"><Check aria-hidden="true" />Added</span>
        : <span className="f-pill bg-paper"><ImagePlus aria-hidden="true" />Add</span>}
      <input
        type="file"
        accept="image/*,application/pdf"
        capture={capture}
        className="sr-only"
        onChange={event => {
          const file = event.target.files[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

const Gap = ({children}) => <div className="mt-5">{children}</div>;
const yesNo = (yes = 'Yes') => [{id: 'no', label: 'No'}, {id: 'yes', label: yes}];
const setupDocs = ['V5C logbook', 'Insurance certificate', 'Driving licence', 'MOT certificate'];

// Each step reads what's already known about the car and returns what to save.
// apply(draft) => {items: [{category, due, repeat, amount, detail}], car: {...}} or null when the answer is incomplete.
export const setupSteps = [
  {
    key: 'mot',
    question: 'When does the MOT run out?',
    init: ({find}) => ({due: find('MOT')?.due || ''}),
    body: ({draft, set}) => <List><DateRow label="MOT expiry" id="due" value={draft.due} onChange={due => set({due})} /></List>,
    apply: draft => draft.due && {items: [{category: 'MOT', due: draft.due, repeat: 12}]},
  },
  {
    key: 'tax',
    question: 'When is road tax due?',
    init: ({find}) => ({due: find('Road tax')?.due || '', amount: find('Road tax')?.amount || ''}),
    body: ({draft, set}) => (
      <List>
        <DateRow label="Renewal date" id="due" value={draft.due} onChange={due => set({due})} />
        <AmountRow label="Amount" value={draft.amount} onChange={amount => set({amount})} />
      </List>
    ),
    apply: draft => draft.due && {items: [{category: 'Road tax', due: draft.due, repeat: 12, amount: draft.amount}]},
  },
  {
    key: 'insurance',
    question: 'Tell us about your insurance.',
    init: ({find}) => ({
      due: find('Insurance renewal')?.due || '',
      pay: find('Insurance payment') ? 'monthly' : find('Insurance renewal') ? 'yearly' : '',
      amount: find('Insurance payment')?.amount || find('Insurance renewal')?.amount || '',
      next: find('Insurance payment')?.due || '',
      detail: find('Insurance renewal')?.detail || '',
    }),
    body: ({draft, set}) => (
      <>
        <List>
          <DateRow label="Renewal date" id="due" value={draft.due} onChange={due => set({due})} />
          <FormRow label="Insurer" htmlFor="detail">
            <input id="detail" value={draft.detail} onChange={event => set({detail: event.target.value})} placeholder="Optional" className={inlineInput} />
          </FormRow>
        </List>
        <Gap><Choices options={[{id: 'yearly', label: 'I pay yearly'}, {id: 'monthly', label: 'I pay monthly'}]} value={draft.pay} onChange={pay => set({pay})} /></Gap>
        {draft.pay && (
          <Gap>
            <List>
              <AmountRow label={draft.pay === 'monthly' ? 'Monthly amount' : 'Yearly amount'} value={draft.amount} onChange={amount => set({amount})} />
              {draft.pay === 'monthly' && <DateRow label="Next payment" id="next" value={draft.next} onChange={next => set({next})} />}
            </List>
          </Gap>
        )}
      </>
    ),
    apply: draft => draft.due && {
      items: [
        {category: 'Insurance renewal', due: draft.due, repeat: 12, detail: draft.detail, amount: draft.pay === 'yearly' ? draft.amount : ''},
        ...(draft.pay === 'monthly' && draft.next ? [{category: 'Insurance payment', due: draft.next, repeat: 1, amount: draft.amount, detail: draft.detail}] : []),
      ],
    },
  },
  {
    key: 'finance',
    question: 'Is the car on finance or lease?',
    init: ({find}) => {
      const item = find('Finance payment') || find('Lease payment');
      return {kind: item ? (item.category === 'Lease payment' ? 'lease' : 'finance') : '', amount: item?.amount || '', next: item?.due || '', detail: item?.detail || ''};
    },
    body: ({draft, set}) => (
      <>
        <Choices options={[{id: 'none', label: 'No, it’s paid off'}, {id: 'finance', label: 'Finance (PCP or HP)'}, {id: 'lease', label: 'Lease'}]} value={draft.kind} onChange={kind => set({kind})} />
        {(draft.kind === 'finance' || draft.kind === 'lease') && (
          <Gap>
            <List>
              <AmountRow value={draft.amount} onChange={amount => set({amount})} />
              <DateRow label="Next payment" id="next" value={draft.next} onChange={next => set({next})} />
              <FormRow label="Provider" htmlFor="detail">
                <input id="detail" value={draft.detail} onChange={event => set({detail: event.target.value})} placeholder="Optional" className={inlineInput} />
              </FormRow>
            </List>
          </Gap>
        )}
      </>
    ),
    apply: draft => draft.kind === 'none' ? {items: []}
      : draft.kind && draft.next && {items: [{category: draft.kind === 'lease' ? 'Lease payment' : 'Finance payment', due: draft.next, repeat: 1, amount: draft.amount, detail: draft.detail}]},
  },
  {
    key: 'service',
    question: 'When was it last serviced?',
    init: ({car}) => ({last: car.lastService || ''}),
    body: ({draft, set}) => <List><DateRow label="Last service" id="last" value={draft.last} onChange={last => set({last})} /></List>,
    apply: draft => draft.last && {car: {lastService: draft.last}, items: [{category: 'Service', due: addMonths(draft.last, 12), repeat: 12}]},
  },
  {
    key: 'mileage',
    question: 'How much do you drive?',
    init: ({car}) => ({value: car.mileage?.value || '', per: car.mileage?.per || 'week'}),
    body: ({draft, set}) => (
      <>
        <List>
          <FormRow label="Miles" htmlFor="miles">
            <input id="miles" type="number" inputMode="numeric" min="0" value={draft.value} onChange={event => set({value: event.target.value})} placeholder="0" className={cn(inlineInput, 'tabular-nums')} />
          </FormRow>
        </List>
        <div className="f-seg mt-4 grid-cols-3" role="radiogroup" aria-label="Per">
          {mileageUnits.map(unit => (
            <button key={unit.id} type="button" role="radio" aria-checked={draft.per === unit.id} onClick={() => set({per: unit.id})}>
              {draft.per === unit.id && <motion.span layoutId="seg-per" className="f-seg-thumb" transition={{duration: 0.35, ease: easeBack}} />}
              <span className="relative">{unit.label}</span>
            </button>
          ))}
        </div>
        {annualMiles(draft) && <p className="f-pill pill-info mt-4 text-[13px]">About {formatMiles(annualMiles(draft))}</p>}
      </>
    ),
    apply: draft => Number(draft.value) > 0 && {car: {mileage: {value: Number(draft.value), per: draft.per}}},
  },
  {
    key: 'tyres',
    question: 'How are your tyres?',
    hint: 'Put a 20p coin into the tread. What can you see?',
    init: ({car}) => ({tread: car.tyres?.tread || '', photo: car.tyres?.photo || ''}),
    body: ({draft, set, upload}) => (
      <>
        <Choices options={treadOptions} value={draft.tread} onChange={tread => set({tread})} />
        <Gap>
          <List>
            <UploadRow label="Photo of a tyre" capture="environment" done={Boolean(draft.photo)} onFile={async file => { const id = await upload('Tyre photo', file); if (id) set({photo: id}); }} />
          </List>
        </Gap>
      </>
    ),
    apply: (draft, {car}) => {
      if (!draft.tread && !draft.photo) return null;
      const tyres = {tread: draft.tread, photo: draft.photo, checked: new Date().toISOString().slice(0, 10)};
      const estimate = estimateTyreChange(tyres, car.mileage);
      return {car: {tyres}, items: estimate ? [{category: 'Tyre change', due: estimate.due, repeat: 0, source: 'tyre-estimate'}] : []};
    },
  },
  {
    key: 'permit',
    question: 'Do you have a parking permit?',
    init: ({find}) => ({has: find('Parking permit') ? 'yes' : '', due: find('Parking permit')?.due || '', detail: find('Parking permit')?.detail || ''}),
    body: ({draft, set}) => (
      <>
        <Choices options={yesNo()} value={draft.has} onChange={has => set({has})} />
        {draft.has === 'yes' && (
          <Gap>
            <List>
              <DateRow label="Expiry date" id="due" value={draft.due} onChange={due => set({due})} />
              <FormRow label="Permit no. or zone" htmlFor="detail">
                <input id="detail" value={draft.detail} onChange={event => set({detail: event.target.value})} placeholder="Optional" className={inlineInput} />
              </FormRow>
            </List>
          </Gap>
        )}
      </>
    ),
    apply: draft => draft.has === 'no' ? {items: []} : draft.has === 'yes' && draft.due && {items: [{category: 'Parking permit', due: draft.due, repeat: 12, detail: draft.detail}]},
  },
  {
    key: 'breakdown',
    question: 'Do you have breakdown cover?',
    init: ({find}) => ({has: find('Breakdown cover') ? 'yes' : '', due: find('Breakdown cover')?.due || '', detail: find('Breakdown cover')?.detail || ''}),
    body: ({draft, set}) => (
      <>
        <Choices options={yesNo()} value={draft.has} onChange={has => set({has})} />
        {draft.has === 'yes' && (
          <Gap>
            <List>
              <DateRow label="Renewal date" id="due" value={draft.due} onChange={due => set({due})} />
              <FormRow label="Provider" htmlFor="detail">
                <input id="detail" value={draft.detail} onChange={event => set({detail: event.target.value})} placeholder="Optional" className={inlineInput} />
              </FormRow>
            </List>
          </Gap>
        )}
      </>
    ),
    apply: draft => draft.has === 'no' ? {items: []} : draft.has === 'yes' && draft.due && {items: [{category: 'Breakdown cover', due: draft.due, repeat: 12, detail: draft.detail}]},
  },
  {
    key: 'documents',
    question: 'Add your documents.',
    init: () => ({}),
    body: ({hasDoc, upload}) => (
      <List>
        {setupDocs.map(type => <UploadRow key={type} label={type} done={hasDoc(type)} onFile={file => upload(type, file)} />)}
      </List>
    ),
    apply: (_, {hasDoc}) => setupDocs.some(hasDoc) && {},
  },
];

export const setupProgress = car => {
  const done = setupSteps.filter(step => car.setup?.[step.key] === 'answered').length;
  return {done, total: setupSteps.length, complete: done === setupSteps.length};
};

export function SetupCard({car, onOpen, className}) {
  const {done, total, complete} = setupProgress(car);
  if (complete) return null;
  // A slim strip: present on every screen that needs it, but never in the way.
  return (
    <button type="button" onClick={onOpen} className={cn('f-card-sm f-press flex h-11 w-full items-center gap-3 rounded-full bg-paper px-4 text-left', className)}>
      <span className="shrink-0 font-display text-[14px] font-bold">{done ? 'Finish setup' : 'Set up car'}</span>
      <span className="f-meter h-3 min-w-0 flex-1"><i style={{width: `${Math.max(6, (done / total) * 100)}%`}} /></span>
      <span className="shrink-0 font-display text-[14px] font-bold tabular-nums">{done}/{total}</span>
      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

export function Setup({account, carIndex, only, onAnswer, onSkip, onUpload, onExit}) {
  const car = account.cars[carIndex];
  const steps = only ? setupSteps.filter(step => only.includes(step.key)) : setupSteps;
  const firstOpen = Math.max(0, steps.findIndex(step => car.setup?.[step.key] !== 'answered'));
  const [index, setIndex] = useState(only ? 0 : firstOpen);
  const [direction, setDirection] = useState(1);
  const docs = (account.documents || []).filter(doc => doc.car === carIndex);
  const ctx = {
    car,
    find: category => account.reminders.find(item => item.car === carIndex && item.category === category && !item.done),
    hasDoc: type => docs.some(doc => doc.type === type),
  };
  const step = steps[index];
  const [draft, setDraft] = useState(() => step.init(ctx));
  const [error, setError] = useState('');
  const last = index === steps.length - 1;

  function move(next) {
    setError('');
    if (next < 0) return onExit();
    if (next >= steps.length) return onExit(true);
    setDirection(next > index ? 1 : -1);
    setIndex(next);
    setDraft(steps[next].init(ctx));
  }
  function submit(event) {
    event.preventDefault();
    const result = step.apply(draft, ctx);
    if (!result) {
      setError('Answer the question, or skip it for now.');
      return;
    }
    onAnswer(carIndex, step.key, result);
    move(index + 1);
  }
  function skip() {
    onSkip(carIndex, step.key);
    move(index + 1);
  }
  const upload = (type, file) => onUpload({car: carIndex, type, file});

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <div className="f-band mt-[max(env(safe-area-inset-top),0.75rem)] bg-yellow px-4 pt-3 pb-6">
        <header className="flex h-14 items-center justify-between gap-3">
          <button type="button" className="f-btn f-btn-secondary f-btn-icon" onClick={() => move(index - 1)} aria-label="Back">
            <ChevronLeft aria-hidden="true" />
          </button>
          <Wordmark />
          <button type="button" className="f-btn f-btn-secondary f-btn-sm" onClick={() => onExit()}>Later</button>
        </header>

        {steps.length > 1 && (
          <div className="f-dots mt-5 flex-wrap" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1}>
            {steps.map((item, i) => (
              <span key={item.key} className={cn('f-dot', i === index ? 'is-on' : car.setup?.[item.key] === 'answered' ? 'is-done' : car.setup?.[item.key] === 'skipped' ? 'bg-ink/25' : '')} />
            ))}
          </div>
        )}

        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step.key}
            custom={direction}
            variants={{enter: d => ({opacity: 0, y: 12 * d}), center: {opacity: 1, y: 0}, exit: {opacity: 0, y: -12}}}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{duration: 0.45, ease: easeBack}}
            className="relative mt-5"
          >
            <p className="flex flex-wrap items-center gap-2.5">
              <Plate reg={car.reg} />
              {steps.length > 1 && <span className="f-label">{index + 1} of {steps.length}</span>}
            </p>
            <h1 className="f-h1 mt-4 text-balance">{step.question}</h1>
            {step.hint && <p className="mt-3 text-[16px] leading-relaxed font-semibold text-pretty">{step.hint}</p>}
          </motion.div>
        </AnimatePresence>
      </div>

      <form className="flex flex-1 flex-col" onSubmit={submit} noValidate>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step.key}
            initial={{opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8, transition: {duration: 0.15}}}
            transition={{duration: 0.45, ease: easeBack, delay: 0.05}}
            className="pt-8"
          >
            {step.body({draft, set: changes => { setError(''); setDraft(current => ({...current, ...changes})); }, upload, hasDoc: ctx.hasDoc})}
            {error && <p role="alert" className="f-error mt-4">{error}</p>}
          </motion.div>
        </AnimatePresence>

        <div className="mt-auto grid gap-4 pt-8">
          <PrimaryButton type="submit">
            {last ? 'Done' : 'Continue'}
            <ArrowRight aria-hidden="true" />
          </PrimaryButton>
          <button type="button" className="f-link mx-auto text-[16px]" onClick={skip}>Skip for now</button>
        </div>
      </form>
    </div>
  );
}
