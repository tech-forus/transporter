// Height the website host has left for the portal (window height under the iframe's top edge), pushed by the host as
// `fc_viewport`. null until it arrives (or when not embedded in the website).
import { useSyncExternalStore } from 'react';

let value: number | null = null;
const listeners = new Set<() => void>();

export const setHostViewport = (h: number) => {
  if (!(h > 0) || h === value) return;
  value = h;
  listeners.forEach(l => l());
};
export const useHostViewport = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => value);
