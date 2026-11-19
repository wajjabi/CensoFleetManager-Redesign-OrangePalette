import {useEffect, useRef, useState} from 'react';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import {Camera, CircleCheck, CircleUserRound, House, Plus, ScanLine} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {AddRow, List, PageHeader, Plate, Section, SectionAction} from '@/components/parts';
import {CarPage, Documents, ItemEditor, ItemRow, activeItems, blankItem, today} from '@/car';
import {Setup, SetupCard} from '@/setup';
import {Account} from '@/settings';
import {syncNotifications} from '@/lib/notify';
import {Checkout} from '@/payments';
import {BookingDetail, BookingRequest, BookingsSection, useBookingSync} from '@/booking';
import {sendBooking, sendCancel} from '@/lib/bookings';
import {estimateTyreChange} from '@/lib/tyres';
import {StepFlow, Welcome, Wordmark, ease, nameStep, phoneInput, regInput} from '@/flow';
import {prototypeAuth, sendCode, verifyCode} from '@/lib/auth';
import {hasApi, setToken} from '@/lib/api';
import {pullAccount, pushAccount} from '@/lib/sync';
import {categoryOf, isNotice} from '@/lib/categories';
import {deleteFile, saveFile} from '@/lib/files';
import {
  addMonths, dateIn, daysUntil, formatReg, isUkMobile, normalisePhone, normaliseReg, readStore, relativeDays,
  uid, writeStore,
} from '@/lib/store';
import {cn} from '@/lib/utils';

const newNotice = {category: 'Parking notice', car: 0, detail: '', due: '', nextAction: 'Pay'};
const validReg = value => /^[A-Z0-9]{2,8}$/.test(normaliseReg(value));
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

export function App() {
  const [store, setStore] = useState(readStore);
  const account = store.current ? store.accounts[store.current] : null;
  const [page, setPage] = useState(account ? 'dashboard' : 'welcome');
  const [notice, setNotice] = useState(null);
  const [carIndex, setCarIndex] = useState(0);
  const [docFocus, setDocFocus] = useState(null);
  const [back, setBack] = useState('dashboard');
  const [setupOnly, setSetupOnly] = useState(null);
  const [photo, setPhoto] = useState('');
  const [toast, setToast] = useState('');
  const [booking, setBooking] = useState(null);

  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo);
  }, [photo]);
  useEffect(() => {
    syncNotifications(account);
  }, [account]);
  // Send changes to the server a moment after they settle.
  useEffect(() => {
    if (!hasApi || !account) return;
    const timer = setTimeout(() => {
      pushAccount(account).then(newer => { if (newer) save(() => newer); });
    }, 1500);
    return () => clearTimeout(timer);
  }, [account]); // eslint-disable-line react-hooks/exhaustive-deps
  const remote = useRef(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  function go(next) {
    setPhoto('');
    setPage(next);
    window.scrollTo(0, 0);
  }
  function commit(next, confirmation, destination = 'dashboard') {
    setStore(next);
    go(destination);
    const saved = writeStore(next);
    if (confirmation) setToast(saved ? confirmation : `${confirmation} Storage is unavailable, so this clears on reload.`);
  }
  function updateAccount(changes, confirmation, destination = 'dashboard') {
    commit({...store, accounts: {...store.accounts, [store.current]: {...account, ...changes}}}, confirmation, destination);
  }

  useBookingSync(account, save);

  // Accounts
  const accountExists = phone => Boolean(store.accounts[normalisePhone(phone)]);
  const sendTo = async phone => {
    try {
      await sendCode(normalisePhone(phone));
      return '';
    } catch (problem) {
      return problem.message;
    }
  };
  const codeStep = {
    key: 'code',
    kind: 'code',
    question: 'Enter the code',
    validate: async (value, {phone}) => {
      if (value.length !== 6) return 'Enter the 6-digit code.';
      const result = await verifyCode(normalisePhone(phone), value);
      if (!result.ok) return result.error;
      if (!hasApi) return '';
      // Signed in: fetch any account already saved on the server.
      try {
        remote.current = await pullAccount();
      } catch {
        return 'We couldn’t load your account. Try again.';
      }
      return '';
    },
    resend: ({phone}) => sendCode(normalisePhone(phone)),
    footnote: prototypeAuth ? 'Prototype · use code 123456' : undefined,
  };
  const signupCode = {
    ...codeStep,
    validate: async (value, values) => {
      const problem = await codeStep.validate(value, values);
      if (problem) return problem;
      return remote.current ? 'There’s already an account with this number. Go back and log in.' : '';
    },
  };
  const loginCode = {
    ...codeStep,
    validate: async (value, values) => {
      const problem = await codeStep.validate(value, values);
      if (problem) return problem;
      return remote.current || accountExists(values.phone) ? '' : 'No account uses this number. Go back and create one.';
    },
  };
  const signupSteps = [
    nameStep,
    {
      key: 'phone',
      question: 'What’s your mobile number?',
      validate: value => !isUkMobile(value) ? 'Enter a UK mobile number, like 07700 900123.'
        : accountExists(value) ? 'There’s already an account with this number. Go back and log in.' : sendTo(value),
      input: phoneInput,
    },
    signupCode,
    {
      key: 'reg',
      plate: true,
      question: 'And your vehicle registration?',
      validate: value => validReg(value) ? '' : 'Enter a registration, like AB12 CDE.',
      input: regInput,
    },
  ];
  const loginSteps = [
    {
      key: 'phone',
      question: 'Welcome back. What’s your mobile number?',
      validate: value => !isUkMobile(value) ? 'Enter a UK mobile number, like 07700 900123.'
        : hasApi || accountExists(value) ? sendTo(value) : 'No account uses this number. Check it, or create an account.',
      input: phoneInput,
    },
    loginCode,
  ];
  const vehicleSteps = [{
    key: 'reg',
    plate: true,
    question: 'Add a vehicle',
    validate: value => !validReg(value) ? 'Enter a registration, like AB12 CDE.'
      : account?.cars.some(car => car.reg === normaliseReg(value)) ? 'This vehicle is already on your account.' : '',
    input: regInput,
  }];

  function signup({name, phone, reg}) {
    const id = normalisePhone(phone);
    const created = {name: name.trim().split(/\s+/)[0], phone: id, cars: [{reg: normaliseReg(reg)}], reminders: []};
    setCarIndex(0);
    setSetupOnly(null);
    commit({accounts: {...store.accounts, [id]: created}, current: id}, '', 'setup');
  }
  function login({phone}) {
    const id = normalisePhone(phone);
    const saved = remote.current ? {...remote.current, phone: id} : store.accounts[id];
    remote.current = null;
    commit({...store, accounts: {...store.accounts, [id]: saved}, current: id}, `Welcome back, ${saved.name}.`);
  }
  function logout() {
    setToken(null);
    commit({...store, current: null}, '', 'welcome');
  }

  // Vehicles and notices
  function addVehicle({reg}) {
    setCarIndex(account.cars.length);
    setSetupOnly(null);
    updateAccount({cars: [...account.cars, {reg: normaliseReg(reg)}]}, '', 'setup');
  }

  // Setup answers save as they go, without leaving the flow.
  function save(change) {
    setStore(current => {
      const id = current.current;
      const next = {...current, accounts: {...current.accounts, [id]: {...current.accounts[id], ...change(current.accounts[id])}}};
      writeStore(next);
      return next;
    });
  }
  function upsert(reminders, carNo, item) {
    const at = reminders.findIndex(entry => entry.car === carNo && entry.category === item.category && !entry.done);
    const entry = {lead: '14 days before', ...(at >= 0 ? reminders[at] : {}), car: carNo, ...item};
    if (entry.source === 'demo-mot') delete entry.source;
    return at >= 0 ? reminders.map((existing, i) => i === at ? entry : existing) : [...reminders, entry];
  }
  function answerSetup(carNo, key, result) {
    save(current => {
      let car = {...current.cars[carNo], ...(result.car || {}), setup: {...current.cars[carNo].setup, [key]: 'answered'}};
      let reminders = (result.items || []).reduce((list, item) => upsert(list, carNo, item), current.reminders);
      // Mileage changes move the tyre estimate.
      if (key === 'mileage' && car.tyres) {
        const estimate = estimateTyreChange(car.tyres, car.mileage);
        if (estimate) reminders = upsert(reminders, carNo, {category: 'Tyre change', due: estimate.due, repeat: 0, source: 'tyre-estimate'});
      }
      return {cars: current.cars.map((entry, i) => i === carNo ? car : entry), reminders};
    });
  }
  function skipSetup(carNo, key) {
    save(current => ({
      cars: current.cars.map((entry, i) => i === carNo && entry.setup?.[key] !== 'answered' ? {...entry, setup: {...entry.setup, [key]: 'skipped'}} : entry),
    }));
  }
  async function uploadSetupDoc({car, type, file}) {
    const id = uid();
    try {
      await saveFile(id, file);
    } catch {
      setToast('Couldn’t save the file. Storage may be full.');
      return null;
    }
    save(current => ({documents: [...(current.documents || []), {id, car, type, name: file.name || type, mime: file.type, size: file.size, added: today()}]}));
    return id;
  }
  function openSetup(index, only = null) {
    setCarIndex(index);
    setSetupOnly(only);
    go('setup');
  }
  function exitSetup(finished) {
    const destination = setupOnly ? 'car' : finished ? 'car' : 'dashboard';
    go(destination);
    if (finished && !setupOnly) setToast('You’re all set up.');
  }
  function openNotice(item, index, image) {
    setBack(page);
    go('review');
    setNotice({car: page === 'car' ? carIndex : 0, ...item, index});
    if (image) setPhoto(URL.createObjectURL(image));
  }
  const openItem = item => openNotice(item, item.index);
  const newItem = options => openNotice(blankItem(options), undefined);
  function openCar(index) {
    setCarIndex(index);
    go('car');
  }
  function openDocs(index, focus = null) {
    setCarIndex(index);
    setDocFocus(focus);
    go('docs');
  }
  const after = () => (back === 'scan' ? 'dashboard' : back);
  function saveNotice(values) {
    const entry = {...notice, ...values, lead: notice.lead || (isNotice(values) ? '1 day before' : '14 days before')};
    delete entry.index;
    if (!categoryOf(entry.category).custom) delete entry.title;
    const reminders = notice.index === undefined ? [...account.reminders, entry]
      : account.reminders.map((item, index) => index === notice.index ? entry : item);
    updateAccount({reminders}, isNotice(entry) ? 'Notice saved. Fleet set the reminder for you.' : 'Saved. Fleet will remind you before it’s due.', after());
  }
  function complete(index) {
    const item = account.reminders[index];
    const repeat = Number(item.repeat) || 0;
    const rolled = repeat > 0 && item.due;
    const next = rolled ? {...item, lastDone: today(), due: addMonths(item.due, repeat)} : {...item, done: true, lastDone: today()};
    updateAccount(
      {reminders: account.reminders.map((entry, i) => i === index ? next : entry)},
      rolled ? `Done. Next one ${relativeDays(next.due).toLowerCase()}.` : 'Marked as handled.',
      after(),
    );
  }
  function payItem(index, {payment, amount, id}) {
    save(current => ({
      reminders: current.reminders.map((entry, i) => i === index ? {...entry, id, amount: entry.amount || amount, done: true, lastDone: today(), payment} : entry),
    }));
  }
  function remove(index) {
    updateAccount({reminders: account.reminders.filter((_, i) => i !== index)}, 'Deleted.', after());
  }
  async function addDocument({car, type, file}) {
    const id = uid();
    try {
      await saveFile(id, file);
    } catch {
      return false;
    }
    const doc = {id, car, type, name: file.name || type, mime: file.type, size: file.size, added: today()};
    updateAccount({documents: [...(account.documents || []), doc]}, `${type} saved.`, 'docs');
    return true;
  }
  function removeDocument(id) {
    deleteFile(id).catch(() => {});
    updateAccount({documents: (account.documents || []).filter(doc => doc.id !== id)}, 'Document deleted.', 'docs');
  }

  // Bookings. booking = {draft} while requesting, {id} when viewing; from = page to return to.
  function openBooking(next) {
    setBooking({...next, from: page});
    go(next.draft ? 'book' : 'booking');
  }
  function requestBooking(entry) {
    setCarIndex(entry.car);
    updateAccount({bookings: [...(account.bookings || []), entry]}, 'Booking requested.', 'car');
    sendBooking(entry, account).then(updates => {
      if (updates) save(current => ({bookings: (current.bookings || []).map(item => item.id === entry.id ? {...item, ...updates} : item)}));
    });
  }
  function cancelBooking(id) {
    const entry = account.bookings.find(item => item.id === id);
    updateAccount({bookings: account.bookings.map(item => item.id === id ? {...item, status: 'cancelled'} : item)}, 'Booking cancelled.', booking.from === 'dashboard' ? 'dashboard' : 'car');
    sendCancel(entry, account);
  }
  const viewing = booking?.id && account?.bookings?.find(item => item.id === booking.id);

  let screen;
  if (!account || page === 'welcome') {
    screen = page === 'signup' ? <StepFlow key="signup" steps={signupSteps} onComplete={signup} onExit={() => go('welcome')} finishLabel="Create account" footnote="Prototype · Your details stay on this device." />
      : page === 'login' ? <StepFlow key="login" steps={loginSteps} onComplete={login} onExit={() => go('welcome')} finishLabel="Log in" footnote="Prototype · Accounts live on this device." />
        : <Welcome key="welcome" onSignup={() => go('signup')} onLogin={() => go('login')} />;
  } else if (page === 'setup' && account.cars[carIndex]) {
    screen = <Setup key={`${carIndex}-${setupOnly}`} account={account} carIndex={carIndex} only={setupOnly} onAnswer={answerSetup} onSkip={skipSetup} onUpload={uploadSetupDoc} onExit={exitSetup} />;
  } else if (page === 'vehicle') {
    screen = <StepFlow key="vehicle" steps={vehicleSteps} onComplete={addVehicle} onExit={() => go('dashboard')} finishLabel="Add vehicle" />;
  } else {
    screen = (
      <AppFrame page={page} back={back} go={go}>
        {page === 'dashboard' && <Dashboard account={account} go={go} openItem={openItem} openCar={openCar} openSetup={openSetup} logout={logout} bookings={<BookingsSection account={account} onOpen={id => openBooking({id})} />} />}
        {page === 'car' && <CarPage account={account} carIndex={carIndex} go={go} openItem={openItem} newItem={newItem} openDocs={openDocs} openSetup={openSetup} bookings={<BookingsSection account={account} carIndex={carIndex} onOpen={id => openBooking({id})} onBook={() => openBooking({draft: {car: carIndex, types: ['Service']}})} />} />}
        {page === 'book' && booking?.draft && <BookingRequest account={account} draft={booking.draft} onBack={() => go(booking.from)} onSubmit={requestBooking} />}
        {page === 'booking' && viewing && <BookingDetail account={account} booking={viewing} backLabel={booking.from === 'dashboard' ? 'Home' : formatReg(account.cars[viewing.car]?.reg || '')} onBack={() => go(booking.from)} onCancel={cancelBooking} />}
        {page === 'docs' && <Documents key={docFocus || carIndex} account={account} carIndex={carIndex} focus={docFocus} go={go} onAdd={addDocument} onDelete={removeDocument} />}
        {page === 'scan' && <Scan go={go} openNotice={openNotice} />}
        {page === 'account' && <Account key={store.current} account={account} onChange={changes => save(() => changes)} onToast={setToast} logout={logout} />}
        {page === 'review' && notice && <ItemEditor key={notice.index ?? 'new'} account={account} item={notice} photo={photo} onBack={() => go(back)} onSave={saveNotice} onDone={complete} onDelete={remove} onPay={() => go('checkout')} onBook={draft => openBooking({draft})} />}
        {page === 'checkout' && notice && <Checkout key={notice.index} account={account} item={notice} onBack={() => go('review')} onCard={card => save(() => ({card}))} onPaid={result => payItem(notice.index, result)} onClose={() => go(after())} />}
      </AppFrame>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {screen}
      <Toast message={toast} onDismiss={() => setToast('')} />
    </MotionConfig>
  );
}

function Toast({message, onDismiss}) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto flex max-w-md justify-center px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
      <AnimatePresence>
        {message && (
          <motion.button
            type="button"
            onClick={onDismiss}
            initial={{opacity: 0, y: -16, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -12, transition: {duration: 0.18}}}
            transition={{duration: 0.35, ease}}
            className="pointer-events-auto flex min-h-11 items-center gap-2.5 rounded-full border border-white/10 bg-popover/90 py-2.5 pr-4 pl-3 text-left text-sm font-medium shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            <CircleCheck className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
            {message}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function AppFrame({page, back, go, children}) {
  const tabs = [
    {id: 'dashboard', label: 'Home', icon: House},
    {id: 'scan', label: 'Scan notice', icon: ScanLine},
    {id: 'account', label: 'Account', icon: CircleUserRound},
  ];
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <main className="flex-1 px-5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-8">
        <motion.div key={page} initial={{opacity: 0, y: 8}} animate={{opacity: 1, y: 0}} transition={{duration: 0.35, ease}}>
          {children}
        </motion.div>
      </main>
      <nav aria-label="Main" className="sticky bottom-0 z-40 border-t border-border bg-background/80 px-5 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur-xl">
        <div className="grid grid-cols-3 gap-2">
          {tabs.map(({id, label, icon: Icon}) => {
            const section = page === 'review' && (back === 'scan' || back === 'account') ? back : page;
            const current = id === 'dashboard' ? section !== 'scan' && section !== 'account' : section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60',
                  current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-[22px]" strokeWidth={current ? 2.2 : 1.8} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function Dashboard({account, go, openItem, openCar, openSetup, logout, bookings}) {
  const active = activeItems(account);
  const tickets = active.filter(isNotice);
  const deadlines = active.filter(item => !isNotice(item));
  const overdue = tickets.filter(item => daysUntil(item.due) < 0).length;

  return (
    <>
      <div className="flex h-14 items-center justify-between">
        <Wordmark />
      </div>

      <h1 className="mt-6 text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
        {greeting()}{account.name ? `, ${account.name}` : ''}.
      </h1>
      {tickets.length > 0 && (
        <p className="mt-2 text-[15px] text-muted-foreground">
          {tickets.length} {tickets.length === 1 ? 'notice needs' : 'notices need'} attention{overdue ? `, ${overdue} overdue` : ''}.
        </p>
      )}

      {account.cars.map((car, index) => <SetupCard key={car.reg} car={car} onOpen={() => openSetup(index)} />)}

      <Section title="Tickets & fines">
        <List>
          {tickets.map(item => <ItemRow key={item.index} item={item} account={account} showCar={account.cars.length > 1} onOpen={openItem} />)}
          <AddRow icon={Camera} onClick={() => go('scan')}>Scan a notice</AddRow>
        </List>
      </Section>

      {bookings}

      <Section title="Vehicles" action={<SectionAction icon={Plus} onClick={() => go('vehicle')}>Add</SectionAction>}>
        <div className="flex flex-wrap gap-2.5">
          {account.cars.map((car, index) => (
            <button
              key={car.reg}
              type="button"
              onClick={() => openCar(index)}
              aria-label={`Open ${car.reg}`}
              className="cursor-pointer rounded-md transition-opacity duration-200 hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none active:opacity-80"
            >
              <Plate reg={car.reg} />
            </button>
          ))}
        </div>
      </Section>

      <Section title="Upcoming">
        {deadlines.length ? (
          <List>
            {deadlines.slice(0, 8).map(item => <ItemRow key={item.index} item={item} account={account} showCar onOpen={openItem} />)}
          </List>
        ) : <p className="text-[15px] text-muted-foreground">No upcoming deadlines.</p>}
      </Section>
    </>
  );
}

function Scan({go, openNotice}) {
  return (
    <>
      <PageHeader onBack={() => go('dashboard')} title="Scan a notice" />
      <label className="mt-8 flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/20 bg-card text-center transition-colors duration-200 hover:border-white/35 focus-within:ring-[3px] focus-within:ring-ring/60">
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary"><Camera className="size-6" aria-hidden="true" /></span>
        <span className="text-[15px] font-medium">Take or choose a photo</span>
        <span className="text-[13px] text-muted-foreground">JPG, PNG or HEIC</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={event => {
            const image = event.target.files[0];
            if (image) openNotice(newNotice, undefined, image);
          }}
        />
      </label>
      <div className="my-6 flex items-center gap-3 text-[13px] text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-14 w-full rounded-[13px] text-[15px] font-medium"
        onClick={() => openNotice({...newNotice, detail: 'DEMO1234', due: dateIn(14), source: 'demo-notice'})}
      >
        Try a sample parking ticket
      </Button>
    </>
  );
}
