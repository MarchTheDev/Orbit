import { SlidersHorizontal } from 'lucide-react';
import type { LibraryDisplay } from '../../hooks/useLibraryDisplay';
import { MAX_COVER_WIDTH, MIN_COVER_WIDTH } from '../../data/coverSize';
import { Popover, Segmented } from '../ui/Popover';

const SHAPES = [
  { value: '2:3', label: '2:3' },
  { value: '3:4', label: '3:4' },
  { value: '1:1', label: 'Square' },
  { value: '16:9', label: 'Wide' },
] as const;
const LABELS = [
  { value: 'title-info', label: 'Title and time' },
  { value: 'title', label: 'Title' },
  { value: 'nothing', label: 'Nothing' },
] as const;
const CORNERS = [{ value: 'square', label: 'Square' }, { value: 'soft', label: 'Soft' }, { value: 'round', label: 'Round' }] as const;
const FITS = [{ value: 'auto', label: 'Auto' }, { value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Whole' }] as const;

/** The size, shape and labels of the covers. */
export function DisplayPanel({
  display,
  coverWidth,
  onChange,
  onCoverWidth,
}: {
  display: LibraryDisplay;
  coverWidth: number;
  onChange: (patch: Partial<LibraryDisplay>) => void;
  onCoverWidth: (width: number) => void;
}) {
  return (
    <Popover label="How covers look" className="w-80" button={<><SlidersHorizontal className="size-4" strokeWidth={1.5} />Look</>}>
          <label className="orbit-field">
            <span>Cover size</span>
            <input
              type="range"
              className="orbit-range w-full"
              min={MIN_COVER_WIDTH}
              max={MAX_COVER_WIDTH}
              value={coverWidth}
              onChange={(event) => onCoverWidth(Number(event.target.value))}
            />
          </label>
          <Segmented label="Shape" value={display.shape} options={SHAPES} onChange={(shape) => onChange({ shape })} />
          <Segmented label="Under the cover" value={display.label} options={LABELS} onChange={(label) => onChange({ label })} />
          <Segmented label="Corners" value={display.corners} options={CORNERS} onChange={(corners) => onChange({ corners })} />
          <Segmented label="Pictures" value={display.fit} options={FITS} onChange={(fit) => onChange({ fit })} />
    </Popover>
  );
}
