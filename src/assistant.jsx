import {useEffect, useRef, useState} from 'react';
import {ArrowUp, Bot, Check, LoaderCircle, Sparkles, X} from 'lucide-react';
import {Band} from '@/components/parts';
import {aiAvailable, ask, localAnswer, proposalText} from '@/lib/assistant';
import {cn} from '@/lib/utils';

const starters = ['What’s due in the next month?', 'Is my car road legal?', 'When should I next service it?', 'I paid my parking ticket'];
const storageKey = id => `fleet-chat:${id}`;
// The conversation stays on this phone for this session only. It is not synced.
const readChat = id => { try { return JSON.parse(sessionStorage.getItem(storageKey(id))) || []; } catch { return []; } };
const writeChat = (id, chat) => { try { sessionStorage.setItem(storageKey(id), JSON.stringify(chat.slice(-30))); } catch { /* storage unavailable */ } };

export function Assistant({account, accountId, onApprove}) {
  const [chat, setChat] = useState(() => readChat(accountId));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  const live = aiAvailable();

  useEffect(() => { writeChat(accountId, chat); endRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'}); }, [chat, accountId]);

  async function send(text) {
    const question = text.trim();
    if (!question || busy) return;
    const next = [...chat, {role: 'user', content: question}];
    setChat(next);
    setDraft('');
    setBusy(true);
    try {
      const answer = live ? await ask(next.map(({role, content}) => ({role, content}))) : localAnswer(account);
      setChat([...next, {role: 'assistant', content: answer.reply, proposals: (answer.proposals || []).map(p => ({...p, state: 'open'}))}]);
    } catch (error) {
      setChat([...next, {role: 'assistant', content: error.message || 'I couldn’t answer just now. Try again in a moment.', failed: true}]);
    } finally {
      setBusy(false);
    }
  }

  async function decide(at, which, approve) {
    const proposal = chat[at].proposals[which];
    let state = 'dismissed';
    if (approve) state = (await onApprove(proposal)) === false ? 'failed' : 'approved';
    setChat(current => current.map((message, i) => i !== at ? message : {...message, proposals: message.proposals.map((p, j) => j === which ? {...p, state} : p)}));
  }

  return (
    <>
      <Band tone="green">
        <h1 className="f-h1 mt-2 text-[1.75rem]">Assistant</h1>
        <p className="mt-2 text-[15px] font-semibold">Ask anything about your cars. I can suggest changes, and nothing happens until you approve it.</p>
      </Band>

      <div className="mt-6 grid gap-3 pb-28" aria-live="polite">
        {!chat.length && (
          <div className="f-card-sm bg-cream p-4">
            <p className="flex items-center gap-2 font-display text-[17px] font-bold"><Sparkles className="size-5" aria-hidden="true" />Try asking</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {starters.map(text => <button key={text} type="button" className="f-chip" onClick={() => send(text)}>{text}</button>)}
            </div>
            {!live && <p className="mt-3 text-[14px] font-semibold text-ink-soft">Offline mode: I can list what’s due. The full assistant needs the Fleet server.</p>}
          </div>
        )}
        {chat.map((message, at) => (
          <div key={at} className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[88%]', message.role === 'user' ? 'f-card-sm bg-orange px-4 py-2.5' : 'grid gap-2')}>
              {message.role === 'user' ? (
                <p className="text-[16px] font-semibold whitespace-pre-wrap">{message.content}</p>
              ) : (
                <>
                  <div className={cn('f-card-sm px-4 py-3', message.failed ? 'bg-urgent-tint' : 'bg-paper')}>
                    <p className="mb-1 flex items-center gap-1.5 f-label"><Bot className="size-4" aria-hidden="true" />Fleet</p>
                    <p className="text-[16px] leading-relaxed font-medium whitespace-pre-wrap">{message.content}</p>
                  </div>
                  {(message.proposals || []).map((proposal, which) => (
                    <div key={which} className="f-card-sm bg-yellow px-4 py-3">
                      <p className="text-[15px] font-bold">{proposalText(proposal, account)}</p>
                      {proposal.state === 'open' ? (
                        <div className="mt-3 grid grid-cols-2 gap-2.5">
                          <button type="button" className="f-btn f-btn-secondary f-btn-sm" onClick={() => decide(at, which, false)}><X aria-hidden="true" />No thanks</button>
                          <button type="button" className="f-btn f-btn-ink f-btn-sm" onClick={() => decide(at, which, true)}><Check aria-hidden="true" />Approve</button>
                        </div>
                      ) : (
                        <p className="mt-2 f-pill bg-paper text-ink">{proposal.state === 'approved' ? 'Done' : proposal.state === 'failed' ? 'Couldn’t do that' : 'Dismissed'}</p>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-[15px] font-semibold text-ink-soft"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Thinking…</p>}
        <div ref={endRef} />
      </div>

      <form
        className="fixed inset-x-0 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.25rem)] z-30 mx-auto flex w-full max-w-md gap-2 px-4"
        onSubmit={event => { event.preventDefault(); send(draft); }}
      >
        <label htmlFor="ask" className="sr-only">Ask the assistant</label>
        <input id="ask" value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} autoComplete="off" placeholder="Ask about your cars…" className="f-input min-w-0 flex-1 shadow-hard-3" />
        <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="f-btn f-btn-primary f-btn-icon disabled:opacity-60"><ArrowUp aria-hidden="true" /></button>
      </form>
    </>
  );
}
