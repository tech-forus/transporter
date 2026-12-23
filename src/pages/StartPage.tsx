// App only. After the basic details and the OTP: give us your files -> do the other steps while we read -> a few taps -> live.
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Camera, Check, FileText, FolderOpen, X } from 'lucide-react';
import AppErrorBoundary from '../components/AppErrorBoundary';
import KycWizardCard from '../components/KycWizardCard';
import Questions, { bottomBar, card, muted, primary } from '../start/Questions';
import Review from '../start/Review';
import { Truck, TruckBar } from '../start/TruckBar';
import { useJob, type Answer } from '../start/job';
import { usePageBack } from '../start/AppBack';
import { shrink } from '../start/photo';

const MAX = 12, MB = 15, ALL_MB = 45;
const OK = /\.(pdf|csv|xlsx|xlsm|xls|docx|jpe?g|png|webp|bmp)$/i;
const KYC_KEY = 'fc_start_kyc';
const second = 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 text-[15px] font-bold text-slate-800 dark:border-[#2a5273] dark:text-slate-100';
const sameFile = new WeakMap<File, string>(); // what the phone gave us, before shrinking: the same file twice is added once
const link = `${muted} block w-full py-2 text-center underline`;

const Files: React.FC<{ more?: boolean; onSent: () => void; onLater: () => void }> = ({ more, onSent, onLater }) => {
  const { send } = useJob();
  const navigate = useNavigate();
  const [files, setFiles] = useState<File[]>([]);
  const [up, setUp] = useState<number | null>(null);
  // No `accept` on the file picker: WhatsApp saves Excel and CSV files under types Android then greys out. add() checks the name.
  const pick = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); // photos being made smaller
  // One batch after another, each on top of the last: a second photo taken while the first is still being made smaller is kept.
  const have = useRef<File[]>([]), queue = useRef<Promise<void>>(Promise.resolve()), waiting = useRef(0);
  const keep = (l: File[]) => { have.current = l; setFiles(l); };
  const add = (chosen: File[]) => {
    if (!chosen.length) return;
    waiting.current += 1; setBusy(true);
    queue.current = queue.current.then(() => addBatch(chosen)).catch(() => {}).finally(() => { waiting.current -= 1; if (!waiting.current) setBusy(false); });
  };
  const addBatch = async (chosen: File[]) => {
    const next = [...have.current];
    for (const raw of chosen) {
      if (next.some((x) => sameFile.get(x) === `${raw.name}|${raw.size}|${raw.lastModified}`)) continue;
      const f = await shrink(raw);
      // The camera calls every photo image.jpg: numbered, so the second page does not replace the first.
      const file = next.some((x) => x.name === f.name) ? new File([f], f.name.replace(/(\.\w+)$/, ` ${next.length + 1}$1`), { type: f.type }) : f;
      if (!OK.test(f.name)) { toast.error(`${f.name}: add a photo, PDF, Excel, Word or CSV file.`); continue; }
      if (f.size > MB * 1024 * 1024) { toast.error(`${f.name} is bigger than ${MB} MB.`); continue; }
      if (next.length >= MAX) { toast.error(`You can add up to ${MAX} files.`); break; }
      if (next.reduce((n, x) => n + x.size, f.size) > ALL_MB * 1024 * 1024) { toast.error(`${f.name}: that is more than ${ALL_MB} MB together.`); continue; }
      sameFile.set(file, `${raw.name}|${raw.size}|${raw.lastModified}`);
      next.push(file); keep([...next]);
    }
  };
  const go = async () => {
    setUp(0);
    try { await send(files, !more, setUp); onSent(); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'The files did not go through. Check your internet and try again.'); setUp(null); }
  };
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold leading-tight text-slate-900 dark:text-white">{more ? 'Add the missing page' : 'Send us your rate card'}</h1>
        <p className={`${muted} mt-1 !text-[15px]`}>{more ? 'We keep the files you already sent and read them together.' : 'Whatever you already give your customers. We set up your prices from it.'}</p>
      </div>
      <div className={`${card} space-y-3`}>
        <Truck className="mx-auto h-12 w-20" />
        <button type="button" className={files.length ? second : `${primary} flex items-center justify-center gap-2`} disabled={busy || up !== null} onClick={() => pick.current?.click()}><FolderOpen size={18} /> {files.length ? 'Add more files' : 'Choose files'}</button>
        <button type="button" className={second} disabled={busy || up !== null} onClick={() => cam.current?.click()}><Camera size={18} /> Take a photo</button>
        <p className={`${muted} text-center`}>Rate card, pincode or ODA list, zone chart. PDF, Excel, Word or photos.</p>
        <input ref={pick} data-testid="files" type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose files" onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; add(l); }} />
        <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo" onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; add(l); }} />
      </div>
      {files.length > 0 && (
        <>
          <ul className="space-y-1.5">{files.map((f) => (
            <li key={f.name} className="flex items-center gap-2 rounded-xl bg-slate-100 pl-3 text-sm font-medium text-slate-800 dark:bg-white/10 dark:text-slate-100"><FileText size={16} className="shrink-0 opacity-60" /><span className="min-w-0 flex-1 truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} disabled={up !== null || busy} className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500" onClick={() => keep(files.filter((x) => x !== f))}><X size={16} /></button></li>))}</ul>
          <div className="h-16" aria-hidden />
          <div className={bottomBar}><button type="button" className={primary} disabled={up !== null || busy} onClick={go}>{busy ? 'Preparing photos' : up === null ? `Send ${files.length} file${files.length > 1 ? 's' : ''}` : `Sending ${Math.round(up * 100)}%`}</button></div>
        </>
      )}
      <div><button type="button" className={link} onClick={() => navigate('/addprice', { state: { from: '/start' } })}>No documents? Type your rates</button><button type="button" className={link} onClick={onLater}>{more ? 'Go back' : 'Do this later'}</button></div>
    </div>
  );
};

const Note: React.FC<{ title: string; text: string; icon?: React.ReactNode; children?: React.ReactNode }> = ({ title, text, icon, children }) => (
  <div className={`${card} space-y-3 text-center`}>{icon}<h1 className="text-xl font-extrabold text-slate-900 dark:text-white">{title}</h1><p className={`${muted} !text-[15px]`}>{text}</p>{children}</div>
);

export default function StartPage() {
  const navigate = useNavigate();
  const { job, failed, answer, refresh } = useJob();
  const [again, setAgain] = useState<'' | 'new' | 'more'>(''); // sending other files instead, or one more
  const [busy, setBusy] = useState(false);
  const [kyc, setKyc] = useState<string>(() => { try { return sessionStorage.getItem(KYC_KEY) || ''; } catch { return ''; } }); // '' | done | later
  const setKycTo = (v: string) => { setKyc(v); try { sessionStorage.setItem(KYC_KEY, v); } catch { /* storage unavailable */ } };
  const home = () => navigate('/overview', { replace: true });
  usePageBack(again ? () => setAgain('') : null);
  const status = again ? 'none' : job?.status;
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); }, [status]);

  const reply = async (a: Record<string, Answer>) => {
    setBusy(true);
    try { await answer(a); } catch (e: any) { toast.error(e?.response?.data?.message || 'Could not send. Please try again.'); refresh(); } finally { setBusy(false); }
  };
  const [kycSeen, setKycSeen] = useState(false); // loaded once they get there; from then on only hidden
  useEffect(() => { if (status === 'reading') setKycSeen(true); }, [status]);
  const asking = status === 'questions' || status === 'review';
  return (
    <div ref={top} className="min-h-screen bg-slate-50 dark:bg-[#0b1b2b]">
      {!again && <TruckBar always />}
      <div className="mx-auto max-w-lg px-4 pb-10 pt-5">
        {!status && <p className={`${muted} py-16 text-center`}>{failed ? 'No connection. Trying again.' : 'Loading'}</p>}
        {status === 'none' && <Files more={again === 'more'} onSent={() => setAgain('')} onLater={() => (again === 'more' ? setAgain('') : home())} />}
        {status === 'questions' && job?.questions && <Questions key={job.questions.map((q) => q.id + (q.error || '')).join()} questions={job.questions} busy={busy} onSend={reply} onAddFile={() => setAgain('more')} />}
        {status === 'review' && job?.review && <Review review={job.review} onLive={refresh} onRestart={() => setAgain('new')} />}
        {status === 'live' && <Note icon={<Check size={40} className="mx-auto text-emerald-600" />} title="Your rates are saved" text="Your prices are set up. You can change your rates any time."><button type="button" className={primary} onClick={home}>Go to my dashboard</button></Note>}
        {status === 'help' && <Note title="We will finish this for you" text="We could not read everything in your files. Our team has them and will contact you. You don't need to wait.">
          <button type="button" className={primary} onClick={home}>Go to my dashboard</button><button type="button" className={link} onClick={() => setAgain('new')}>Send clearer files</button><button type="button" className={link} onClick={() => navigate('/addprice', { state: { from: '/start' } })}>Type my rates instead</button></Note>}
        {/* The other steps go on while we read. Kept mounted (hidden) when a question comes up, so nothing typed or picked is lost. */}
        {(status === 'reading' || (asking && kycSeen)) && !kyc && (
          <div hidden={asking}>
            <div className="mb-3"><h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Meanwhile, your business papers</h1><p className={`${muted} mt-0.5`}>Shippers trust a verified transporter. You can also do this later.</p></div>
            <AppErrorBoundary><KycWizardCard onComplete={() => setKycTo('done')} /></AppErrorBoundary>
            <button type="button" className={link} onClick={() => setKycTo('later')}>Do this later</button>
          </div>
        )}
        {status === 'reading' && kyc && <Note icon={<Truck className="mx-auto h-12 w-20" />} title="Reading your rates" text="This takes about a minute. You can look around the app; we will show you when it is ready."><button type="button" className={second} onClick={home}>Go to my dashboard</button></Note>}
      </div>
    </div>
  );
}
