import { LoaderCircle, MessageSquarePlus, SendHorizontal, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Answer, Suggestions } from '../../components/assistant/AnswerParts.jsx';
import { LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard, { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { assistantService } from '../../services/assistant.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatRatioPct } from '../../utils/format.js';

const MAX = 500;
const ALLOW_KEY = 'econex:assistant-personal-ai';
const readAllow = () => { try { return localStorage.getItem(ALLOW_KEY) === 'on'; } catch { return false; } };

function Chats({ chats, current, onOpen, onNew, onDelete, onDeleteAll }) {
  return (
    <div className="space-y-3">
      <Button variant="secondary" className="w-full" onClick={onNew}><MessageSquarePlus className="size-4" aria-hidden /> New conversation</Button>
      {chats.length === 0 && <p className="text-xs text-slate-500">Your earlier conversations will appear here.</p>}
      <ul className="max-h-80 space-y-1 overflow-y-auto" aria-label="Earlier conversations">
        {chats.map((c) => (
          <li key={c.id} className={cn('group flex items-center rounded-lg', c.id === current ? 'bg-white/10' : 'hover:bg-white/5')}>
            <button type="button" onClick={() => onOpen(c.id)} aria-current={c.id === current || undefined} className="min-w-0 flex-1 px-3 py-2 text-left">
              <span className="block truncate text-xs text-slate-200">{c.title}</span>
              <span className="block text-[11px] text-slate-500">{formatDateIST(c.updatedAt)} · {c.count} {c.count === 1 ? 'question' : 'questions'}</span>
            </button>
            <button type="button" onClick={() => onDelete(c.id)} aria-label={`Delete “${c.title}”`} className="mr-1 rounded p-1.5 text-slate-500 hover:bg-white/10 hover:text-loss"><Trash2 className="size-3.5" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {chats.length > 1 && <button type="button" onClick={onDeleteAll} className="text-xs text-slate-500 hover:text-loss">Delete all conversations</button>}
    </div>
  );
}

const STEPS = ['Finding the right data…', 'Reading the sources…', 'Writing and checking the answer…', 'Still working. The free AI can be slow at busy times…'];
function Working() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = [900, 2600, 12000].map((ms, n) => setTimeout(() => setI(n + 1), ms));
    return () => t.forEach(clearTimeout);
  }, []);
  return <p role="status" className="flex items-center gap-2 text-sm text-slate-400"><LoaderCircle className="size-4 animate-spin" aria-hidden /> {STEPS[i]}</p>;
}

function Privacy({ status, allow, setAllow }) {
  return (
    <div className="space-y-3 text-xs leading-relaxed text-slate-400">
      <p>{status.aiOn
        ? 'For public questions (companies, ESG, news) your question and the ECONEX facts it needs are sent to a free AI service. Google may use text sent to its free service to improve its products, so do not type private details. ECONEX removes phone numbers, emails, PAN and card numbers before anything is sent.'
        : 'No AI service is connected. Nothing you type leaves ECONEX.'}</p>
      <p>Your name, email and password are never sent. Your conversations are stored in your ECONEX account until you delete them.</p>
      {status.personalAi && (
        <label className="flex items-start gap-2 text-slate-300">
          <input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} className="mt-0.5 size-4 accent-emerald-500" />
          <span>Let an AI word the answers about my portfolio, watchlist and investor profile. The figures go to Groq, which says it does not keep them by default. Portfolio names are not sent. Without this, ECONEX writes those answers itself.</span>
        </label>
      )}
    </div>
  );
}

function Tested({ test }) {
  const { plan, search, guard, ai } = test.results;
  const rows = [
    ['Found the right data', plan && `${plan.right} of ${plan.questions} questions`, 'Questions it had never seen, judged before any AI was involved. A wrong pick usually means “I can’t help with that”, not a wrong number.'],
    ['Found the right passage in a company report', search && `${formatRatioPct(search.plain, 0)} (everyday words), ${formatRatioPct(search.keyword, 0)} (report words)`, 'The right part of the report was among the 5 passages it read. Using the words of the report helps.'],
    ['Stopped a wrong answer', guard && `${guard.wrongStopped} of ${guard.wrong}`, 'Correct answers were changed on purpose: a wrong number, unit, direction or source, an invented fact, or advice.'],
    ['Let a correct answer through', guard && `${guard.correctPassed} of ${guard.correct}`, 'The check should not block answers that are right.'],
    ['AI answers that passed the check', ai && `${ai.shown} of ${ai.asked}`, 'Real questions to the free AI. ECONEX worded the rest itself.'],
  ].filter(([, v]) => v);
  return (
    <>
      <dl className="divide-y divide-white/5">
        {rows.map(([label, v, note]) => (
          <div key={label} className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[1fr_auto]">
            <dt className="text-sm text-slate-200">{label}</dt><dd className="text-sm tabular-nums text-white sm:text-right">{v}</dd>
            <dd className="text-xs text-slate-500 sm:col-span-2">{note}</dd>
          </div>
        ))}
      </dl>
      {!ai && <p className="mt-2 text-xs text-amber-300">The wording by a live AI has not been tested yet.</p>}
      <ul className="mt-3 ml-4 list-disc space-y-1 text-xs text-slate-500">{test.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      <p className="mt-2 text-xs text-slate-500">Tested {formatDateIST(test.testedAt)}.</p>
    </>
  );
}

export default function AssistantPage() {
  const [params, setParams] = useSearchParams();
  const chatId = params.get('chat');
  const status = useAsync(() => assistantService.status(), []);
  const [chats, setChats] = useState([]);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState(params.get('ask')?.slice(0, MAX) ?? '');
  const [pending, setPending] = useState(null); // { question, from }: the question being answered and its conversation
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [allow, setAllowState] = useState(readAllow);
  const end = useRef(null);
  const input = useRef(null);
  const opened = useRef(null); // the conversation on screen; the address bar follows a moment later

  const setAllow = (on) => { setAllowState(on); try { localStorage.setItem(ALLOW_KEY, on ? 'on' : 'off'); } catch { /* not remembered */ } };
  const refresh = useCallback(() => assistantService.chats().then((r) => setChats(r.data.chats)).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (chatId === opened.current) return undefined;
    opened.current = chatId;
    setError(null);
    setMessages([]);
    if (!chatId) return undefined;
    let live = true;
    let done = false;
    setLoading(true);
    assistantService.chat(chatId).then((r) => { if (live) setMessages(r.data.messages); })
      .catch((e) => { if (!live) return; if (e.status === 404) opened.current = null; setError(e.status === 404 ? 'This conversation no longer exists.' : e.message); })
      .finally(() => { done = true; if (live) setLoading(false); });
    return () => { live = false; if (!done) { setLoading(false); opened.current = undefined; } }; // left before it loaded: load it next time
  }, [chatId]);

  useEffect(() => { if (pending || messages.length) end.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [messages.length, pending]);

  const ask = async (question, options = {}) => {
    const q = question.trim();
    if (q.length < 2 || pending || loading) return;
    const from = opened.current;
    setPending({ question: q, from }); setError(null); setText('');
    try {
      const { data } = await assistantService.ask({ question: q, chatId: from, aiForPersonal: options.allow ?? allow });
      if (opened.current === from) { // the user did not open another conversation meanwhile
        setMessages((m) => (data.chatId === from || !from ? [...m, data.message] : [data.message]));
        opened.current = data.chatId;
        if (data.chatId !== from) setParams({ chat: data.chatId }, { replace: !from });
      }
      refresh();
    } catch (e) {
      setText(q);
      setError(e.status === 0 ? 'ECONEX did not answer in time. Your question is still in the box: try again in a minute.' : e.message);
    } finally { setPending(null); }
  };
  const allowAndAsk = (question) => { setAllow(true); ask(question, { allow: true }); };
  const startNew = () => { setParams({}); setText(''); setError(null); input.current?.focus(); };
  const removeChat = async (id) => {
    try {
      setChats((await assistantService.remove(id)).data.chats);
      if (id === chatId) startNew();
    } catch (e) { setError(e.message); }
  };
  const removeAll = async () => {
    if (!window.confirm('Delete all your conversations? This cannot be undone.')) return;
    try { setChats((await assistantService.removeAll()).data.chats); startNew(); } catch (e) { setError(e.message); }
  };

  const s = status.data?.data;
  const list = <Chats chats={chats} current={chatId} onOpen={(id) => setParams({ chat: id })} onNew={startNew} onDelete={removeChat} onDeleteAll={removeAll} />;
  const waiting = pending && (pending.from === chatId || pending.from === opened.current) ? pending.question : null;
  const empty = !messages.length && !waiting && !loading;

  return (
    <div className="space-y-6">
      <PageIntro page="assistant" title="AI Research Assistant" />
      <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="lg:hidden"><Card><Disclosure heading="h2" title={`Conversations (${chats.length})`} titleClass="text-sm font-semibold text-slate-100">{list}</Disclosure></Card></div>
        <div className="hidden lg:block"><Card><h2 className="mb-3 text-sm font-semibold text-slate-100">Conversations</h2>{list}</Card></div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Ask a question" explain={empty ? 'assistantChat' : undefined}
              subtitle={s && !s.aiOn ? 'No AI is connected yet: ECONEX answers in its own words, from the same data.' : undefined} />
            {status.error && <p role="alert" className="mb-3 text-sm text-loss">{status.error.message}</p>}
            {empty && s && <div className="mb-5"><p className="mb-2 text-xs text-slate-400">Try one of these:</p><Suggestions items={s.examples} onAsk={ask} label="Example questions" /></div>}
            {loading && <LoadingState label="Opening the conversation…" />}

            {!loading && (messages.length > 0 || waiting) && (
              <ol className="mb-5 space-y-6" aria-label="Conversation">
                {messages.map((m, i) => (
                  <li key={`${m.at}-${m.question}`} className="space-y-3">
                    <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand-500/15 px-4 py-2.5 text-sm text-slate-100 [overflow-wrap:anywhere]"><span className="sr-only">You asked: </span>{m.question}</p>
                    <Answer answer={m.answer} latest={i === messages.length - 1} busy={Boolean(pending)} onAsk={ask} canAllow={Boolean(s?.personalAi) && !allow} onAllow={() => allowAndAsk(m.question)} />
                  </li>
                ))}
                {waiting && (
                  <li className="space-y-3">
                    <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand-500/15 px-4 py-2.5 text-sm text-slate-100 [overflow-wrap:anywhere]">{waiting}</p>
                    <Working />
                  </li>
                )}
              </ol>
            )}
            <p className="sr-only" aria-live="polite">{!pending && messages.length > 0 ? 'The answer is ready.' : ''}</p>
            {error && <p role="alert" className="mb-3 text-sm text-loss">{error}</p>}

            <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Your question</span>
                <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={2} placeholder="For example: What does Infosys say about water?"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }}
                  className="block w-full resize-none rounded-lg border border-white/10 bg-ink-900 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
              </label>
              <Button type="submit" disabled={text.trim().length < 2} loading={Boolean(pending)} aria-label="Ask">{!pending && <SendHorizontal className="size-4" aria-hidden />}<span className="max-sm:sr-only">Ask</span></Button>
            </form>
            <p className="mt-2 text-[11px] text-slate-500">For learning and research, not investment advice. Check important facts in the sources.{text.length > 400 ? ` ${MAX - text.length} characters left.` : ''}</p>
            <div ref={end} />
          </Card>

          {s && <CollapsibleCard title="Privacy: what is sent where" subtitle={s.personalAi ? `AI for your own portfolio and profile: ${allow ? 'allowed' : 'off'}` : undefined}><Privacy status={s} allow={allow} setAllow={setAllow} /></CollapsibleCard>}
          <CollapsibleCard title="How an answer is made" explain="assistantHow">
            <ol className="ml-4 list-decimal space-y-1.5 text-xs leading-relaxed text-slate-300">
              <li>ECONEX works out which of its data your question needs. This is the <Term k="rag">retrieval</Term> step.</li>
              <li>It reads that data: the same scores, prices, reports and news you see on the other pages.</li>
              <li>A <Term k="llm">language model</Term> puts those facts into simple words. It may not add or calculate anything.</li>
              <li>ECONEX checks the text: every number must stand in the <Term k="citation">source</Term> it cites. If one does not, the AI gets one more try. Then ECONEX writes the answer itself.</li>
            </ol>
          </CollapsibleCard>
          {s?.test && <CollapsibleCard title="How well it works" explain="assistantTests"><Tested test={s.test} /></CollapsibleCard>}
        </div>
      </div>
    </div>
  );
}
