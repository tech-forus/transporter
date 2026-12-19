// Pictures for the go-public popup.
import React from 'react';

/** Feet-up hammock scene: shown once KYC is sent or verified, so they know the waiting is on us. */
export const Chill: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 200 120" className={className} role="img" aria-label="Someone relaxing in a hammock">
    <circle cx="164" cy="26" r="14" fill="#fbbf24" />
    <path d="M28 108 V34 M172 108 V46" stroke="#92643a" strokeWidth="6" strokeLinecap="round" />
    <path d="M28 34 q-20 -8 -24 8 M28 34 q2 -22 24 -16 M28 34 q22 -4 22 14 M28 34 q-12 -20 -26 -12" fill="none" stroke="#16a34a" strokeWidth="6" strokeLinecap="round" />
    <path d="M30 58 Q100 122 170 58 Q100 96 30 58 Z" fill="var(--a600,#7c3aed)" />
    <circle cx="66" cy="66" r="10" fill="#f2b98f" />
    <path d="M75 74 Q100 90 126 74 L146 66" fill="none" stroke="#334155" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 110 H192" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/** A rate made for one shipper never reaches another: the server switches them to their own copy before anything goes public. */
export const PrivacyDiagram: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 360 150" className={className} role="img" aria-label="Your current shipper keeps their own rate. New shippers see only your public rate.">
    <path d="M120 50 H150 M210 50 H240" stroke="var(--a600,#7c3aed)" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M70 84 Q70 132 180 132 Q290 132 290 84" fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="5 5" />
    {[{ x: 10, name: 'Your shipper', line: 'keeps own rate', tag: '🔒 private' }, { x: 240, name: 'New shippers', line: 'see public rate', tag: '🌐 public' }].map((s) => (
      <g key={s.name}>
        <rect x={s.x} y="16" width="110" height="68" rx="12" className="fill-white stroke-slate-200 dark:fill-[#0d2438] dark:stroke-white/15" strokeWidth="1.5" />
        <text x={s.x + 55} y="38" textAnchor="middle" className="fill-slate-900 text-[13px] font-bold dark:fill-white">{s.name}</text>
        <text x={s.x + 55} y="54" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-400">{s.line}</text>
        <rect x={s.x + 22} y="62" width="66" height="15" rx="7" fill="var(--a100,#ede9fe)" />
        <text x={s.x + 55} y="73" textAnchor="middle" className="text-[10px] font-bold" fill="var(--a700,#6d28d9)">{s.tag}</text>
      </g>
    ))}
    <circle cx="180" cy="50" r="30" fill="var(--a600,#7c3aed)" />
    <text x="180" y="55" textAnchor="middle" className="fill-white text-[14px] font-black">You</text>
    <circle cx="180" cy="132" r="11" fill="#ef4444" />
    <path d="M175 127 L185 137 M185 127 L175 137" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    <text x="180" y="112" textAnchor="middle" className="fill-red-600 text-[10px] font-bold dark:fill-red-400">never shared</text>
  </svg>
);
