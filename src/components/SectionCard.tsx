import React from 'react';

// One card style for every Profile section: plain white card, small sentence-case title, optional right-side slot.
const SectionCard = ({ title, right, children, className, flat }: {
  title: string; right?: React.ReactNode; children: React.ReactNode; className?: string;
  flat?: boolean; // inside a modal: the modal is the card, so no border/padding; header leaves room for the close button
}) => (
  <section className={`${flat ? '' : 'rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-[#1d3f5c] dark:bg-[#0d2438]'} ${className ?? ''}`}>
    <div className={`mb-3 flex items-center gap-2 ${flat ? 'border-b border-slate-100 pb-3 pr-9 dark:border-white/5' : ''}`}>
      <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
      {right && <div className="ml-auto text-xs text-slate-500 dark:text-[#8fb0cf]">{right}</div>}
    </div>
    {children}
  </section>
);

export default SectionCard;
