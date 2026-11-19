import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './fleet.css';

const storageKey = 'fleet-react-v1';
const legacyKey = 'fleet-dashboard-v1';
const empty = {name:'', cars:[], reminders:[]};
const dateIn = days => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};
const displayDate = date => date ? new Intl.DateTimeFormat('en-GB', {dateStyle:'medium'}).format(new Date(date + 'T12:00')) : 'Date unknown';
const isNotice = item => ['Parking notice', 'Speeding notice'].includes(item.category);
const newNotice = {category:'Parking notice', car:0, detail:'', due:'', nextAction:'Pay'};
function readData() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || localStorage.getItem(legacyKey)) || empty;
  } catch {
    return empty;
  }
}

function App() {
  const [data, setData] = useState(readData);
  const [page, setPage] = useState(data.cars.length ? 'dashboard' : 'signup');
  const [notice, setNotice] = useState(null);
  const [photo, setPhoto] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo);
  }, [photo]);

  function navigate(next) {
    setError('');
    setMessage('');
    setPhoto('');
    setPage(next);
    window.scrollTo(0, 0);
  }
  function save(next, confirmation) {
    setData(next);
    navigate('dashboard');
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setMessage(confirmation);
    } catch {
      setMessage(confirmation + ' Browser storage is unavailable. Changes will clear on reload.');
    }
  }
  function addVehicle(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const reg = values.get('reg').trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{1,8}$/.test(reg) || data.cars.some(car => car.reg.replace(/\s/g, '') === reg)) {
      setError('Enter a valid registration for a car you haven’t already added.');
      return;
    }
    save({...data, name:values.get('name')?.trim().split(/\s+/)[0] || data.name, cars:[...data.cars, {reg}],
      reminders:[...data.reminders, {car:data.cars.length, category:'MOT', due:dateIn(28), lead:'14 days before', source:'demo-mot', done:false}]},
    'Sample MOT reminder added.');
  }
  function openNotice(item, index, image) {
    navigate('review');
    setNotice({...item, index});
    if (image) setPhoto(URL.createObjectURL(image));
  }
  function saveNotice(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const entry = {...notice, ...values, car:Number(values.car), lead:'1 day before'};
    delete entry.index;
    const reminders = notice.index === undefined ? [...data.reminders, entry] :
      data.reminders.map((item, index) => index === notice.index ? entry : item);
    save({...data, reminders}, 'Notice saved. Fleet set its reminder timing.');
  }
  function complete(index) {
    save({...data, reminders:data.reminders.map((item, i) => i === index ? {...item, done:true} : item)}, 'Marked as handled.');
  }

  const active = data.reminders.map((item,index) => ({...item,index})).filter(item => !item.done)
    .sort((a,b) => (a.due || '').localeCompare(b.due || ''));
  const tickets = active.filter(isNotice);
  const deadlines = active.filter(item => !isNotice(item));

  return <div className="shell">
    <header><span className="brand">FLEET</span><span className="preview">Prototype</span></header>
    <main>
      {page === 'signup' || page === 'vehicle' ? <>
        {page === 'vehicle' && <button className="quiet" onClick={() => navigate('dashboard')}>← Dashboard</button>}
        <h1>{page === 'signup' ? 'Set up Fleet' : 'Add a vehicle'}</h1>
        <p>Use sample details to see Fleet set up an MOT reminder.</p>
        <form onSubmit={addVehicle}>
          {page === 'signup' && <>
            <label>Full name<input name="name" autoComplete="name" maxLength={80} required /></label>
            <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <label>Mobile number<input name="phone" type="tel" autoComplete="tel" minLength={10} maxLength={20} required /></label>
          </>}
          <label>Vehicle registration<input name="reg" placeholder="AB12 CDE" maxLength={12} autoCapitalize="characters" required /></label>
          {error && <p role="alert" className="urgent">{error}</p>}
          <button className="primary">{page === 'signup' ? 'Set up Fleet' : 'Add vehicle'}</button>
        </form>
      </> : null}
      {page === 'dashboard' && <>
        <h1>{data.name ? 'Hey, ' + data.name + '.' : 'Your dashboard'}</h1>
        <section className="card" aria-labelledby="tickets">
          <h2 id="tickets">Tickets &amp; Fines</h2>
          <p>{tickets.length ? tickets.length + (tickets.length === 1 ? ' notice to handle' : ' notices to handle') : 'No open notices recorded.'}</p>
          {tickets.map(item => <button key={item.index} className="row" onClick={() => openNotice(item, item.index)}>
            <strong>{item.category}</strong>
            <span className={item.due < dateIn(0) ? 'urgent' : ''}>{item.nextAction || 'Review'} · {displayDate(item.due)}</span>
          </button>)}
          <button className="primary" onClick={() => navigate('scan')}>Scan a notice</button>
        </section>
        <section className="card" aria-labelledby="vehicles">
          <h2 id="vehicles">Your vehicles</h2>
          <div className="plates">{data.cars.map(car => <span className="plate" key={car.reg}>{car.reg}</span>)}</div>
          <button className="quiet" onClick={() => navigate('vehicle')}>+ Add vehicle</button>
        </section>
        <section className="card" aria-labelledby="deadlines">
          <h2 id="deadlines">Vehicle deadlines</h2>
          {deadlines.length ? deadlines.map(item => <div key={item.index} className="row">
            <strong>{item.title || item.category}</strong>
            <span>{data.cars[item.car]?.reg} · {displayDate(item.due)}{item.source === 'demo-mot' ? ' · Sample date' : ''}</span>
          </div>) : <p>No vehicle deadlines available.</p>}
        </section>
      </>}
      {page === 'scan' && <>
        <button className="quiet" onClick={() => navigate('dashboard')}>← Dashboard</button>
        <h1>Scan a notice</h1>
        <p>Choose a photo to review it alongside the notice details.</p>
        <form>
          <label>Take or choose a photo<input type="file" accept="image/*" capture="environment" onChange={event => {
            const image = event.target.files[0];
            if (image) openNotice(newNotice, undefined, image);
          }} /></label>
          <button type="button" onClick={() => openNotice({...newNotice, detail:'DEMO1234', due:dateIn(14), source:'demo-notice'})}>Try a sample parking ticket</button>
        </form>
      </>}
      {page === 'review' && <>
        <button className="quiet" onClick={() => navigate(notice.index === undefined ? 'scan' : 'dashboard')}>← Back</button>
        <h1>Review notice</h1>
        <p>{notice.source === 'demo-notice' ? 'Check the sample details before saving.' : 'Use the deadline on the notice. Fleet will set up the reminder.'}</p>
        {photo && <img className="document" src={photo} alt="Photograph of the notice" />}
        <form onSubmit={saveNotice}>
          <label>Notice type<select name="category" defaultValue={notice.category}><option>Parking notice</option><option>Speeding notice</option></select></label>
          <label>Vehicle<select name="car" defaultValue={notice.car}>{data.cars.map((car,i) => <option key={car.reg} value={i}>{car.reg}</option>)}</select></label>
          <label>Notice reference (optional)<input name="detail" defaultValue={notice.detail} maxLength={80} /></label>
          <label>Deadline on the notice<input type="date" name="due" defaultValue={notice.due} required /></label>
          <label>Next action<select name="nextAction" defaultValue={notice.nextAction ?? ''}><option value="">Review notice</option><option>Pay</option><option>Challenge</option><option>Respond to notice</option><option>Pay fixed penalty</option><option>Other</option></select></label>
          <button className="primary">Confirm notice</button>
          {notice.index !== undefined && <button type="button" onClick={() => complete(notice.index)}>Mark handled</button>}
        </form>
      </>}
      <div role="status" className="status">{message}</div>
    </main>
    {data.cars.length > 0 && <nav aria-label="Fleet navigation">
      <button aria-current={page === 'dashboard' ? 'page' : undefined} onClick={() => navigate('dashboard')}>Dashboard</button>
      <button aria-current={page === 'scan' ? 'page' : undefined} onClick={() => navigate('scan')}>Scan notice</button>
    </nav>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App />);
