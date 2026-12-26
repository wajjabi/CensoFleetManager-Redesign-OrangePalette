import {useState} from 'react';
import {Bug, Heart, Lightbulb, MessageCircle} from 'lucide-react';
import {PageHeader} from '@/components/parts';
import {PrimaryButton} from '@/flow';
import {api, hasApi} from '@/lib/api';
import {canSync} from '@/lib/sync';
import {cn} from '@/lib/utils';

const kinds = [
  {id: 'bug', label: 'Something’s broken', icon: Bug, tile: 'bg-red text-white'},
  {id: 'idea', label: 'An idea', icon: Lightbulb, tile: 'bg-yellow'},
  {id: 'praise', label: 'Something I like', icon: Heart, tile: 'bg-green'},
  {id: 'other', label: 'Something else', icon: MessageCircle, tile: 'bg-blue'},
];
export const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';
const SUPPORT = import.meta.env.VITE_SUPPORT_EMAIL || 'support@censofleet.co.uk';
const device = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent.slice(0, 200));

// Bug reports and beta feedback, straight to the staff console's bug tracker.
export function Feedback({onBack, onToast, from}) {
  const [kind, setKind] = useState('bug');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const live = hasApi && canSync();

  async function submit(event) {
    event.preventDefault();
    if (message.trim().length < 3) { setError('Tell us a little more.'); return; }
    if (!live) {
      const body = encodeURIComponent(`${message.trim()}\n\n—\nType: ${kind}\nScreen: ${from}\nApp: ${APP_VERSION}\nDevice: ${device()}`);
      window.location.href = `mailto:${SUPPORT}?subject=${encodeURIComponent(`Censo Fleet feedback (${kind})`)}&body=${body}`;
      return;
    }
    setBusy(true);
    try {
      await api('POST', '/feedback', {kind, message: message.trim(), screen: from, device: device(), appVersion: APP_VERSION});
      onToast('Thanks, we’ve got it.');
      onBack();
    } catch (problem) {
      setError(problem.message || 'Couldn’t send it. Try again.');
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader onBack={onBack} backLabel="Account" tone="blue" title="Send feedback" description="Found a bug or have an idea? It goes straight to the team building Fleet." />
      <form className="mt-8 grid gap-5" onSubmit={submit} noValidate>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="What kind of feedback">
          {kinds.map(option => {
            const Icon = option.icon;
            return (
              <button key={option.id} type="button" role="radio" aria-checked={kind === option.id} onClick={() => setKind(option.id)}
                className={cn('f-card-sm f-press flex items-center gap-2.5 p-3 text-left', kind === option.id ? 'bg-yellow' : 'bg-paper')}>
                <span className={cn('f-tile-ic is-sm', option.tile)}><Icon aria-hidden="true" /></span>
                <span className="font-display text-[14px] leading-tight font-bold">{option.label}</span>
              </button>
            );
          })}
        </div>
        <div>
          <label htmlFor="feedback" className="f-field-label">{kind === 'bug' ? 'What happened, and what did you expect?' : 'Tell us'}</label>
          <textarea id="feedback" value={message} onChange={event => { setMessage(event.target.value); setError(''); }} rows={6} maxLength={4000} className="f-input min-h-36 py-3" />
          {error && <p role="alert" className="f-error mt-2">{error}</p>}
        </div>
        <PrimaryButton type="submit" disabled={busy}>{busy ? 'Sending…' : live ? 'Send' : 'Email it to us'}</PrimaryButton>
        <p className="text-center text-[13px] font-semibold text-ink-soft">We include your phone model and app version {APP_VERSION} to help fix bugs.</p>
      </form>
    </>
  );
}
