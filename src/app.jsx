import {useEffect, useRef, useState} from 'react';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import {Bot, Check, CircleUserRound, House, ImageUp, Plus, ScanLine} from 'lucide-react';
import {PageHeader} from '@/components/parts';
import {CarPage, Documents, blankItem, today} from '@/car';
import {ItemEditor} from '@/editor';
import {Setup} from '@/setup';
import {Dashboard} from '@/home';
import {Account} from '@/settings';
import {syncNotifications} from '@/lib/notify';
import {Checkout} from '@/payments';
import {BookingDetail, BookingRequest, BookingsSection, useBookingSync} from '@/booking';
import {sendBooking, sendCancel} from '@/lib/bookings';
import {estimateTyreChange} from '@/lib/tyres';
import {StepFlow, Welcome, easeBack, emailInput, nameStep, phoneInput, regInput} from '@/flow';
import {LOGIN, prototypeAuth, sendCode, verifyCode} from '@/lib/auth';
import {api, getToken, hasApi, setToken} from '@/lib/api';
import {pullAccount, pushAccount} from '@/lib/sync';
import {describeVehicle, fromLookup, lookupVehicle} from '@/lib/vehicles';
import {lapseDiscounts, parseNotice} from '@/lib/notice';
import {categoryOf, isNotice} from '@/lib/categories';
import {backupFile, deleteFile, removeBackup, saveFile} from '@/lib/files';
import {Assistant} from '@/assistant';
import {Inbox} from '@/inbox';
import {Feedback} from '@/feedback';
import {PerkRequest, PlanPage, usePlanSync} from '@/plan';
import {closesNotice} from '@/editor';
import {carLimit, planOf, sizeOf} from '@/lib/plans';
import {readNoticeText} from '@/lib/assistant';
import {registerPush, unregisterPush} from '@/lib/push';
import {notifyOf} from '@/lib/notify';
import {
  addMonths, dateIn, displayDate, formatMoney, formatReg, isEmail, isUkMobile, normaliseEmail, normalisePhone, normaliseReg, readStore, relativeDays,
  uid, writeStore,
} from '@/lib/store';

const newNotice = {category: 'Parking notice', car: 0, detail: '', due: '', nextAction: 'Pay'};
const validReg = value => /^[A-Z0-9]{2,8}$/.test(normaliseReg(value));
// Sign-in is by email by default; VITE_LOGIN=phone switches to SMS codes.
const byEmail = LOGIN === 'email';
const loginId = value => (byEmail ? normaliseEmail(value) : normalisePhone(value));
const login = byEmail
  ? {valid: isEmail, invalid: 'Enter an email address, like you@example.com.', thing: 'email address', input: emailInput, ask: 'What’s your email?', hint: 'We’ll email you a 6-digit code to sign in. No password needed.', codeHint: 'We’ve emailed you a 6-digit code. Check your spam folder if it isn’t there.'}
  : {valid: isUkMobile, invalid: 'Enter a UK mobile number, like 07700 900123.', thing: 'number', input: phoneInput, ask: 'What’s your mobile number?', hint: undefined, codeHint: 'We’ve texted you a 6-digit code.'};

export function App() {
  const [store, setStore] = useState(readStore);
  const account = store.current ? store.accounts[store.current] : null;
  const [page, setPage] = useState(account ? 'dashboard' : 'welcome');
  const [notice, setNotice] = useState(null);
  const [carIndex, setCarIndex] = useState(0);
  const [docFocus, setDocFocus] = useState(null);
  const [back, setBack] = useState('dashboard');
  const [setupOnly, setSetupOnly] = useState(null);
  const [setupFrom, setSetupFrom] = useState('dashboard');
  const [photo, setPhoto] = useState('');
  const [toast, setToast] = useState('');
  const [booking, setBooking] = useState(null);
  const [perkType, setPerkType] = useState(null);
  const photoBlob = useRef(null);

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
  // Vehicle lookups made at the registration step, by reg; and a reg the DVLA didn't know that the user confirmed.
  const looked = useRef({});
  const unknownReg = useRef('');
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
  usePlanSync(account, save);
  // Register this phone for server push once signed in with push switched on.
  useEffect(() => {
    if (account && notifyOf(account).push) registerPush();
  }, [store.current]); // eslint-disable-line react-hooks/exhaustive-deps

  // A scanned ticket whose early-payment date has passed now needs the full amount by the final deadline.
  useEffect(() => {
    if (!account) return;
    const {lapsed} = lapseDiscounts(account.reminders, dateIn(0));
    if (!lapsed.length) return;
    save(current => ({reminders: lapseDiscounts(current.reminders, dateIn(0)).reminders}));
    const [first] = lapsed;
    setToast(lapsed.length > 1
      ? `${lapsed.length} early-payment discounts have ended. Your reminders now show the full amounts.`
      : `The early-payment discount on your ${categoryOf(first.category).label.toLowerCase()} has ended. It’s now ${formatMoney(first.amount)} by ${displayDate(first.due)}.`);
  }, [account]); // eslint-disable-line react-hooks/exhaustive-deps

  // Accounts
  const accountExists = value => Boolean(store.accounts[loginId(value)]);
  const sendTo = async value => {
    try {
      await sendCode(loginId(value));
      return '';
    } catch (problem) {
      return problem.message;
    }
  };
  const codeStep = {
    key: 'code',
    kind: 'code',
    question: 'Enter the code',
    hint: login.codeHint,
    validate: async (value, {login: id}) => {
      if (value.length !== 6) return 'Enter the 6-digit code.';
      const result = await verifyCode(loginId(id), value);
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
    resend: ({login: id}) => sendCode(loginId(id)),
    footnote: prototypeAuth ? 'Prototype · use code 123456' : undefined,
  };
  const signupCode = {
    ...codeStep,
    validate: async (value, values) => {
      const problem = await codeStep.validate(value, values);
      if (problem) return problem;
      return remote.current ? `There’s already an account with this ${login.thing}. Go back and log in.` : '';
    },
  };
  const loginCode = {
    ...codeStep,
    validate: async (value, values) => {
      const problem = await codeStep.validate(value, values);
      if (problem) return problem;
      return remote.current || accountExists(values.login) ? '' : `No account uses this ${login.thing}. Go back and create one.`;
    },
  };
  const signupSteps = [
    nameStep,
    {
      key: 'login',
      question: login.ask,
      hint: login.hint,
      validate: value => !login.valid(value) ? login.invalid
        : accountExists(value) ? `There’s already an account with this ${login.thing}. Go back and log in.` : sendTo(value),
      input: login.input,
    },
    signupCode,
    {
      key: 'reg',
      plate: true,
      question: 'And your vehicle registration?',
      validate: value => validReg(value) ? checkReg(value) : 'Enter a registration, like AB12 CDE.',
      input: regInput,
    },
    byEmail ? {
      key: 'contact',
      question: 'And your mobile number?',
      hint: 'For text and WhatsApp reminders. Leave it blank to skip.',
      validate: value => !value.trim() || isUkMobile(value) ? '' : 'Enter a UK mobile number, like 07700 900123, or leave it blank.',
      input: {...phoneInput, placeholder: '07700 900123 (optional)'},
    } : {
      key: 'contact',
      question: 'And your email?',
      hint: 'For email reminders and booking confirmations. Leave it blank to skip.',
      validate: value => !value.trim() || isEmail(value) ? '' : 'Enter an email address, or leave it blank.',
      input: {...emailInput, placeholder: 'you@example.com (optional)'},
    },
  ];
  const loginSteps = [
    {
      key: 'login',
      question: `Welcome back. ${login.ask}`,
      hint: login.hint,
      validate: value => !login.valid(value) ? login.invalid
        : hasApi || accountExists(value) ? sendTo(value) : `No account uses this ${login.thing}. Check it, or create an account.`,
      input: login.input,
    },
    loginCode,
  ];
  const vehicleSteps = [{
    key: 'reg',
    plate: true,
    question: 'Add a vehicle',
    validate: value => !validReg(value) ? 'Enter a registration, like AB12 CDE.'
      : account?.cars.some(car => car.reg === normaliseReg(value)) ? 'This vehicle is already on your account.' : checkReg(value),
    input: regInput,
  }];

  // Looks the reg up before moving on. Only an unknown reg stops the flow, and only once.
  async function checkReg(value) {
    const reg = normaliseReg(value);
    const result = await lookupVehicle(reg);
    looked.current[reg] = result?.vehicle || null;
    if (result?.notFound && unknownReg.current !== reg) {
      unknownReg.current = reg;
      return `We couldn’t find ${formatReg(reg)} with the DVLA. Check it, or tap Continue again to add it anyway.`;
    }
    return '';
  }
  // A new car from its reg, with whatever the lookup found.
  function newCar(value) {
    const reg = normaliseReg(value);
    const {details, items, answered} = fromLookup(looked.current[reg]);
    const car = {reg, ...(details && {details}), ...(answered.length && {setup: Object.fromEntries(answered.map(key => [key, 'answered']))})};
    const found = details && describeVehicle(details);
    const message = found ? `Found your ${found.split(' · ')[0]}.${items.length ? ` ${items.map(item => item.category === 'MOT' ? 'MOT' : 'road tax').join(' and ')} date${items.length > 1 ? 's' : ''} added.` : ''}` : '';
    return {car, items, message};
  }

  function signup({name, login: value, reg, contact}) {
    const id = loginId(value);
    const {car, items, message} = newCar(reg);
    const extra = contact?.trim() ? (byEmail ? {contactPhone: normalisePhone(contact)} : {email: normaliseEmail(contact)}) : {};
    const created = {name: name.trim().split(/\s+/)[0], ...(byEmail ? {email: id} : {phone: id}), ...extra, cars: [car], reminders: items.reduce((list, item) => upsert(list, 0, item), [])};
    setCarIndex(0);
    setSetupOnly(null);
    commit({accounts: {...store.accounts, [id]: created}, current: id}, message, 'setup');
  }
  function logIn({login: value}) {
    const id = loginId(value);
    const saved = remote.current ? {...remote.current, ...(byEmail ? {email: id} : {phone: id})} : store.accounts[id];
    remote.current = null;
    commit({...store, accounts: {...store.accounts, [id]: saved}, current: id}, `Welcome back, ${saved.name}.`);
  }
  async function deleteAccount() {
    if (hasApi && getToken()) {
      try {
        await api('DELETE', '/account');
      } catch {
        setToast('Couldn’t delete your account. Check your connection and try again.');
        return false;
      }
    }
    await Promise.all((account.documents || []).map(doc => deleteFile(doc.id).catch(() => {})));
    const accounts = {...store.accounts};
    delete accounts[store.current];
    setToken(null);
    commit({accounts, current: null}, 'Your account has been deleted.', 'welcome');
    return true;
  }
  function logout() {
    unregisterPush().finally(() => setToken(null));
    commit({...store, current: null}, '', 'welcome');
  }

  // Vehicles and notices
  function addVehicle({reg}) {
    const carNo = account.cars.length;
    if (carNo >= carLimit(account)) {
      setToast(`Your ${sizeOf(planOf(account).size).label} plan covers ${carLimit(account)} car${carLimit(account) > 1 ? 's' : ''}. Switch to Multi-car or Family to add more.`);
      go('plan');
      return;
    }
    const {car, items, message} = newCar(reg);
    setCarIndex(carNo);
    setSetupOnly(null);
    updateAccount({cars: [...account.cars, car], reminders: items.reduce((list, item) => upsert(list, carNo, item), account.reminders)}, message, 'setup');
  }
  // Fetch the latest DVLA/DVSA record for a car and move its MOT and tax dates if they changed.
  async function refreshVehicle(carNo) {
    const result = await lookupVehicle(account.cars[carNo].reg);
    if (!result?.vehicle) {
      setToast(result?.notFound ? 'The DVLA has no record of this registration.' : 'Couldn’t update the vehicle details. Try again later.');
      return;
    }
    const {details, items} = fromLookup(result.vehicle);
    save(current => ({
      cars: current.cars.map((entry, i) => i === carNo ? {...entry, details} : entry),
      reminders: items.reduce((list, item) => upsert(list, carNo, item), current.reminders),
    }));
    setToast('Vehicle details updated.');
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
    if (account.backupDocs) backupFile(id, file);
    save(current => ({documents: [...(current.documents || []), {id, car, type, name: file.name || type, mime: file.type, size: file.size, added: today()}]}));
    return id;
  }
  function openSetup(index, only = null) {
    setCarIndex(index);
    setSetupOnly(only);
    setSetupFrom(page === 'car' ? 'car' : 'dashboard');
    go('setup');
  }
  function exitSetup(finished) {
    // A single question returns to where it was asked; the full run ends on the car page.
    const destination = setupOnly ? setupFrom : finished ? 'car' : 'dashboard';
    go(destination);
    if (finished && !setupOnly) setToast('You’re all set up.');
  }
  function openNotice(item, index, image) {
    setBack(page);
    go('review');
    setNotice({car: page === 'car' ? carIndex : 0, ...item, index});
    photoBlob.current = image || null;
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
  async function saveNotice(values) {
    const entry = {...notice, ...values, lead: notice.lead || (isNotice(values) ? '1 day before' : '14 days before')};
    // A ticket marked paid or cancelled by the issuer is closed.
    if (isNotice(entry) && closesNotice(entry.status) && !entry.done) Object.assign(entry, {done: true, lastDone: today(), history: [...(entry.history || []), {date: today(), ...(entry.amount && {amount: Number(entry.amount)}), ...(entry.status === 'paid' && {paid: true})}]});
    // Keep the photo of a scanned notice with the car's documents.
    let documents = account.documents || [];
    const image = photoBlob.current;
    if (image && !entry.docId) {
      const docId = uid();
      try {
        await saveFile(docId, image);
        documents = [...documents, {id: docId, car: Number(entry.car) || 0, type: 'Ticket or notice', name: image.name || `Notice ${entry.detail || ''}`.trim(), mime: image.type, size: image.size, added: today()}];
        entry.docId = docId;
        if (account.backupDocs) backupFile(docId, image);
      } catch { /* the reminder still saves without the photo */ }
      photoBlob.current = null;
    }
    delete entry.index;
    // Keep what the photo said about the deadlines; drop the reading notes.
    if (entry.scan) entry.scan = entry.scan.failed ? undefined : {issuer: entry.scan.issuer, discount: entry.scan.discount, full: entry.scan.full};
    if (!categoryOf(entry.category).custom) delete entry.title;
    const reminders = notice.index === undefined ? [...account.reminders, entry]
      : account.reminders.map((item, index) => index === notice.index ? entry : item);
    updateAccount({reminders, documents}, entry.done ? 'Ticket closed.' : isNotice(entry) ? 'Notice saved. We’ll remind you before it’s due.' : 'Saved. We’ll remind you before it’s due.', after());
  }
  function complete(index) {
    const item = account.reminders[index];
    const repeat = Number(item.repeat) || 0;
    const rolled = repeat > 0 && item.due;
    const logged = {date: today(), ...(item.amount !== undefined && item.amount !== '' && {amount: Number(item.amount)})};
    const history = [...(item.history || []), logged];
    const next = rolled ? {...item, lastDone: today(), due: addMonths(item.due, repeat), history} : {...item, done: true, lastDone: today(), history};
    updateAccount(
      {reminders: account.reminders.map((entry, i) => i === index ? next : entry)},
      rolled ? `Done. Next one ${relativeDays(next.due).toLowerCase()}.` : 'Marked as handled.',
      after(),
    );
  }
  function payItem(index, {payment, amount, id}) {
    save(current => ({
      reminders: current.reminders.map((entry, i) => i === index ? {...entry, id, amount: entry.amount || amount, done: true, lastDone: today(), payment, status: 'paid', history: [...(entry.history || []), {date: today(), amount: payment.total, paid: true}]} : entry),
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
    if (account.backupDocs) backupFile(id, file);
    updateAccount({documents: [...(account.documents || []), doc]}, `${type} saved.`, 'docs');
    return true;
  }
  function removeDocument(id) {
    deleteFile(id).catch(() => {});
    removeBackup(id);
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

  // The assistant only proposes; these run when the person taps Approve. Return false if it can't be done.
  function approve(proposal) {
    const carNo = proposal.reg ? account.cars.findIndex(car => normaliseReg(car.reg) === normaliseReg(proposal.reg)) : 0;
    if (proposal.type === 'add_reminder') {
      if (carNo < 0) return false;
      const entry = {category: proposal.category, car: carNo, due: proposal.due, repeat: categoryOf(proposal.category).repeat ?? 0, lead: isNotice(proposal) ? '1 day before' : '14 days before',
        ...(proposal.amount !== null && {amount: proposal.amount}), ...(proposal.title && {title: proposal.title}), ...(proposal.note && {detail: proposal.note}), source: 'assistant'};
      save(current => ({reminders: [...current.reminders, entry]}));
      setToast('Reminder added.');
      return true;
    }
    if (proposal.type === 'mark_done') {
      const item = account.reminders[proposal.index];
      if (!item || item.done) return false;
      const repeat = Number(item.repeat) || 0;
      const history = [...(item.history || []), {date: today(), ...(item.amount && {amount: Number(item.amount)})}];
      const next = repeat > 0 && item.due ? {...item, lastDone: today(), due: addMonths(item.due, repeat), history} : {...item, done: true, lastDone: today(), history};
      save(current => ({reminders: current.reminders.map((entry, i) => i === proposal.index ? next : entry)}));
      setToast('Marked as done.');
      return true;
    }
    if (proposal.type === 'request_booking') {
      if (carNo < 0) return false;
      openBooking({draft: {car: carNo, types: proposal.services}});
      return true;
    }
    if (proposal.type === 'request_perk') {
      setPerkType(proposal.perk);
      go('perk');
      return true;
    }
    return false;
  }

  // Scans: when the server's AI is on, the text read on the phone gets a second, smarter reading.
  async function improveScan(text, scanned) {
    const ai = await readNoticeText(text);
    if (!ai) return scanned;
    const carNo = ai.vehicle_reg ? account.cars.findIndex(car => car.reg === normaliseReg(ai.vehicle_reg)) : -1;
    const due = ai.discount_due && ai.discount_due >= dateIn(0) ? ai.discount_due : ai.full_due || scanned.due;
    const amount = due === ai.discount_due ? ai.discount_amount : ai.full_amount;
    return {
      ...scanned, category: ai.category || scanned.category, ...(ai.reference && {detail: ai.reference}), ...(carNo >= 0 && {car: carNo}),
      ...(due && {due}), ...(amount !== null && amount !== undefined && {amount}),
      scan: {...scanned.scan, failed: false, ai: true, issuer: ai.issuer || scanned.scan?.issuer, url: ai.payment_url || undefined,
        discount: ai.discount_amount ? {amount: ai.discount_amount, due: ai.discount_due} : scanned.scan?.discount,
        full: ai.full_amount ? {amount: ai.full_amount, due: ai.full_due} : scanned.scan?.full},
    };
  }

  let screen;
  if (!account || page === 'welcome') {
    screen = page === 'signup' ? <StepFlow key="signup" steps={signupSteps} onComplete={signup} onExit={() => go('welcome')} finishLabel="Create account" footnote="Prototype · Your details stay on this device." />
      : page === 'login' ? <StepFlow key="login" steps={loginSteps} onComplete={logIn} onExit={() => go('welcome')} finishLabel="Log in" footnote="Prototype · Accounts live on this device." />
        : <Welcome key="welcome" onSignup={() => go('signup')} onLogin={() => go('login')} />;
  } else if (page === 'setup' && account.cars[carIndex]) {
    screen = <Setup key={`${carIndex}-${setupOnly}`} account={account} carIndex={carIndex} only={setupOnly} onAnswer={answerSetup} onSkip={skipSetup} onUpload={uploadSetupDoc} onExit={exitSetup} />;
  } else if (page === 'review' && notice) {
    screen = <ItemEditor key={notice.index ?? 'new'} account={account} item={notice} photo={photo} onBack={() => go(back)} onSave={saveNotice} onDone={complete} onDelete={remove} onPay={() => go('checkout')} onBook={draft => openBooking({draft})} onOpenDoc={openDocs} />;
  } else if (page === 'vehicle') {
    screen = <StepFlow key="vehicle" steps={vehicleSteps} onComplete={addVehicle} onExit={() => go('dashboard')} finishLabel="Add vehicle" />;
  } else {
    screen = (
      <AppFrame page={page} back={back} go={go}>
        {page === 'dashboard' && <Dashboard account={account} go={go} openItem={openItem} openCar={openCar} openSetup={openSetup} newItem={newItem} openDocs={openDocs} openBooking={id => openBooking({id})} bookService={car => openBooking({draft: {car, types: ['Service']}})} />}
        {page === 'car' && <CarPage account={account} carIndex={carIndex} go={go} openItem={openItem} newItem={newItem} openDocs={openDocs} openSetup={openSetup} onRefresh={() => refreshVehicle(carIndex)} bookings={<BookingsSection account={account} carIndex={carIndex} onOpen={id => openBooking({id})} onBook={() => openBooking({draft: {car: carIndex, types: ['Service']}})} />} />}
        {page === 'book' && booking?.draft && <BookingRequest account={account} draft={booking.draft} onBack={() => go(booking.from)} onSubmit={requestBooking} />}
        {page === 'booking' && viewing && <BookingDetail account={account} booking={viewing} backLabel={booking.from === 'dashboard' ? 'Home' : formatReg(account.cars[viewing.car]?.reg || '')} onBack={() => go(booking.from)} onCancel={cancelBooking} />}
        {page === 'docs' && <Documents key={docFocus || carIndex} account={account} carIndex={carIndex} focus={docFocus} go={go} onAdd={addDocument} onDelete={removeDocument} />}
        {page === 'scan' && <Scan account={account} go={go} openNotice={openNotice} improve={improveScan} />}
        {page === 'account' && <Account key={store.current} account={account} onChange={changes => save(() => changes)} onToast={setToast} logout={logout} onDelete={deleteAccount} go={go} />}
        {page === 'assistant' && <Assistant account={account} accountId={store.current} onApprove={approve} />}
        {page === 'inbox' && <Inbox account={account} go={go} openItem={openItem} openBooking={id => openBooking({id})} />}
        {page === 'plan' && <PlanPage account={account} onBack={() => go('account')} onSave={changes => save(() => changes)} onToast={setToast} openPerk={type => { setPerkType(type); go('perk'); }} />}
        {page === 'perk' && perkType && <PerkRequest key={perkType} account={account} type={perkType} onBack={() => go('plan')} onToast={setToast}
          onDone={request => { save(current => ({perks: [...(current.perks || []), request], perkUsage: undefined})); setToast('Request sent. We’ll be in touch.'); go('plan'); }} />}
        {page === 'feedback' && <Feedback onBack={() => go('account')} onToast={setToast} from={back} />}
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
            initial={{opacity: 0, scale: 0.6, y: -8}}
            animate={{opacity: 1, scale: 1, y: 0}}
            exit={{opacity: 0, y: -12, transition: {duration: 0.2}}}
            transition={{duration: 0.45, ease: easeBack}}
            className="f-card-sm pointer-events-auto flex min-h-14 w-full items-center gap-3 py-2.5 pr-4 pl-2.5 text-left text-[15px] font-semibold"
          >
            <span className="f-tile-ic is-sm bg-green"><Check className="[animation:swing-a_.42s_var(--ease-swing)_.1s_both]" aria-hidden="true" /></span>
            {message}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function AppFrame({page, back, go, children}) {
  const tabs = [
    // Each tab has its own pill colour; the pill blends from one to the next as it slides.
    {id: 'dashboard', label: 'Home', icon: House, pill: '#ef6b32'},
    {id: 'scan', label: 'Scan', icon: ScanLine, pill: '#69d3fa'},
    {id: 'assistant', label: 'Assistant', icon: Bot, pill: '#ffd84d'},
    {id: 'account', label: 'Account', icon: CircleUserRound, pill: '#5cf1a4'},
  ];
  const section = page === 'review' && (back === 'scan' || back === 'account') ? back : ['plan', 'perk', 'feedback'].includes(page) ? 'account' : page;
  const active = Math.max(0, tabs.findIndex(tab => tab.id === section));
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper">
      <main className="flex-1 px-5 pb-10">
        <div key={page} className="f-stack">
          {children}
        </div>
      </main>
      <nav aria-label="Main" className="sticky bottom-0 z-40 bg-gradient-to-t from-paper from-60% to-transparent px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="f-card-sm relative grid grid-cols-4 rounded-[22px] p-1">
          {/* One pill that slides under the current tab, changing colour on the way. */}
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] p-1"
            initial={false}
            animate={{x: `${active * 100}%`}}
            transition={{duration: 0.4, ease: easeBack}}
          >
            <motion.span
              className="block size-full rounded-[16px] border-[3px] border-ink shadow-hard-3"
              initial={false}
              animate={{backgroundColor: tabs[active].pill}}
              transition={{duration: 0.35, ease: 'linear'}}
            />
          </motion.span>
          {tabs.map(({id, label, icon: Icon}, index) => {
            const current = index === active;
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={current ? 'page' : undefined}
                className="group relative flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 font-display text-[12px] font-bold focus-visible:outline-none"
              >
                <Icon className="relative size-[22px] transition-transform duration-200 [transition-timing-function:var(--ease-back)] group-hover:-translate-y-0.5 group-active:scale-90" aria-hidden="true" />
                <span className="relative">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function Scan({account, go, openNotice, improve}) {
  const [progress, setProgress] = useState(null);

  async function read(image) {
    setProgress(0);
    let scanned;
    try {
      const {readText} = await import('@/lib/ocr');
      const text = await readText(image, fraction => setProgress(Math.round(fraction * 100)));
      const {car, found, issuer, discount, full, ...fields} = parseNotice(text, {cars: account.cars});
      scanned = {...fields, ...(car !== null && {car}), source: 'scan', scan: {issuer, discount, full, found}};
      if (!found.length) scanned = {...newNotice, source: 'scan', scan: {failed: true}};
      setProgress(100);
      scanned = await improve(text, scanned);
    } catch {
      scanned = {...newNotice, source: 'scan', scan: {failed: true}};
    }
    setProgress(null);
    openNotice({...newNotice, ...scanned}, undefined, image);
  }

  const reading = progress !== null;
  return (
    <>
      <PageHeader
        onBack={() => go('dashboard')}
        tone="yellow"
        title="Scan a notice"
        description="Photograph a parking ticket or penalty notice. We’ll read the deadline and amount for you to check. The photo stays on your phone."
      />
      {reading ? (
        <div role="status" aria-live="polite" className="f-card mt-8 flex aspect-[4/3] flex-col items-center justify-center gap-4 bg-cream px-8 text-center">
          <span className="f-tile-ic is-lg bg-orange"><ScanLine aria-hidden="true" /></span>
          <span className="f-h2">Reading your notice…</span>
          <span className="h-3 w-full overflow-hidden rounded-full border-[2.5px] border-ink bg-paper">
            <span className="block h-full bg-orange transition-[width] duration-300" style={{width: `${progress}%`}} />
          </span>
          <span className="text-[15px] font-semibold text-ink-soft">{progress < 35 ? 'Getting ready. The first scan takes a little longer.' : `${progress}%`}</span>
        </div>
      ) : (
        <label className="f-card f-press mt-8 flex aspect-[4/3] flex-col items-center justify-center gap-3 border-dashed bg-cream text-center focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-ink">
          <span className="f-tile-ic is-lg bg-orange"><ImageUp aria-hidden="true" /></span>
          <span className="mt-2 f-h2">Take or choose a photo</span>
          <span className="text-[15px] font-semibold text-ink-soft">Lay it flat, in good light, with the whole page in view</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={event => {
              const image = event.target.files[0];
              event.target.value = '';
              if (image) read(image);
            }}
          />
        </label>
      )}
      <div className="my-7 flex items-center gap-3 f-label" aria-hidden="true">
        <span className="h-[3px] flex-1 rounded-full bg-ink" />or<span className="h-[3px] flex-1 rounded-full bg-ink" />
      </div>
      <button
        type="button"
        disabled={reading}
        className="f-btn f-btn-secondary f-btn-block disabled:opacity-60"
        onClick={() => openNotice({...newNotice, detail: 'DEMO1234', due: dateIn(14), source: 'demo-notice'})}
      >
        <Plus aria-hidden="true" />Try a sample parking ticket
      </button>
    </>
  );
}
