import React, { useState } from 'react';
import { Wand2 } from 'lucide-react';
import { parseChargeSentence, describeParsedCharge, type ParsedCharge } from '../lib/contractExtras';

// "Write it the way your rate card says it" box. The transporter types one line; we show back what we understood
// and only apply it when they confirm, so nothing changes by surprise.
interface Props {
  example: string;
  onApply: (p: ParsedCharge) => void;
}

const ChargeSentenceInput: React.FC<Props> = ({ example, onApply }) => {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const parsed = text.trim() ? parseChargeSentence(text) : null;

  const apply = () => {
    setTried(true);
    if (!parsed) return;
    onApply(parsed);
    setText('');
    setTried(false);
  };

  return (
    <div className="rounded-lg border border-dashed border-indigo-300 bg-indigo-50/50 p-2.5">
      <label className="flex items-center gap-1.5 text-[12px] font-semibold text-indigo-800">
        <Wand2 size={13} /> Or write it the way your rate card says it
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => { setText(e.target.value); setTried(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }}
          placeholder={`e.g. ${example}`}
          className="min-w-[220px] flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
        <button type="button" onClick={apply} disabled={!text.trim()} className="rounded-md bg-indigo-600 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-indigo-300">
          Use this
        </button>
      </div>
      {parsed && <p className="mt-1.5 text-[12px] text-emerald-700">We understood: <b>{describeParsedCharge(parsed)}</b>. Press "Use this" to fill it in.</p>}
      {!parsed && text.trim() && tried && <p className="mt-1.5 text-[12px] text-red-600">We could not read that. Write an amount with ₹ or %, for example: {example}</p>}
    </div>
  );
};

export default ChargeSentenceInput;
