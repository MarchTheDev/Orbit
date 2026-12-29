import type { CSSProperties, ReactNode } from 'react';
import type { RomDevice } from '../../data/romSystems';
import type { SystemShelf } from '../../utils/roms';

const DEVICES: Record<RomDevice, ReactNode> = {
  handheld: <><rect x="14" y="34" width="72" height="38" rx="14" /><rect x="33" y="41" width="34" height="22" /><path d="M23 49v8M19 53h8" /><circle cx="77" cy="51" r="3" /></>,
  pad: <><rect x="12" y="36" width="76" height="32" rx="16" /><path d="M28 46v12M22 52h12" /><circle cx="66" cy="52" r="3" /><circle cx="76" cy="52" r="3" /><circle cx="71" cy="46" r="3" /><circle cx="71" cy="58" r="3" /></>,
  pad3: <><path d="M18 36q32-10 64 0l5 40q-8 8-14-3l-6-15h-8l-3 24q-6 7-12 0l-3-24h-8l-6 15q-6 11-14 3z" /><circle cx="50" cy="48" r="5" /></>,
  disc: <><circle cx="50" cy="52" r="32" /><circle cx="50" cy="52" r="9" /></>,
  cube: <><rect x="24" y="28" width="52" height="50" rx="4" /><circle cx="50" cy="48" r="13" /><path d="M34 70h32" /></>,
  cabinet: <><path d="M32 18h36l4 34H28zM28 52l-6 12h56l-6-12M26 64v22h48V64" /><rect x="37" y="26" width="26" height="18" /><path d="M42 58v-5" /></>,
};

/** A card for every system there are games for. */
export function SystemCards({ shelves, chosen, onChoose }: { shelves: SystemShelf[]; chosen?: string; onChoose: (id: string) => void }) {
  return (
    <div className="orbit-systems">
      {shelves.map(({ system, count, ready }) => (
        <button
          key={system.id}
          type="button"
          data-orbit-pad="tile"
          aria-pressed={chosen === undefined ? undefined : chosen === system.id}
          style={{ '--hue': system.hue } as CSSProperties}
          onClick={() => onChoose(system.id)}
        >
          <svg viewBox="0 0 100 100" aria-hidden>{DEVICES[system.device]}</svg>
          <b>{system.name}</b>
          <span>{ready ? `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'}` : 'Needs an emulator'}</span>
        </button>
      ))}
    </div>
  );
}
