import { buttonPrint, buttonTitle, commandLabel, type PadMap, type PadNames } from '../../utils/padMap';

type Shape = { index: number; x: number; y: number; width?: number };
const ROUND: Shape[] = [
  { index: 0, x: 426, y: 196 },
  { index: 1, x: 467, y: 155 },
  { index: 2, x: 385, y: 155 },
  { index: 3, x: 426, y: 114 },
];
const LONG: Shape[] = [
  { index: 6, x: 118, y: 6, width: 74 },
  { index: 7, x: 368, y: 6, width: 74 },
  { index: 4, x: 104, y: 44, width: 96 },
  { index: 5, x: 360, y: 44, width: 96 },
  { index: 8, x: 200, y: 124, width: 66 },
  { index: 9, x: 284, y: 124, width: 66 },
];
const STICKS: Shape[] = [
  { index: 10, x: 134, y: 155 },
  { index: 11, x: 342, y: 232 },
];

/** A controller to press: every button says what it does, and one is chosen. */
export function PadDrawing({ map, names, chosen, held, onChoose }: { map: PadMap; names: PadNames; chosen: number; held: readonly number[]; onChoose: (index: number) => void }) {
  const key = (shape: Shape) => {
    const { index, x, y, width } = shape;
    const stick = index >= 10;
    return (
      <g
        key={index}
        role="button"
        tabIndex={0}
        aria-pressed={chosen === index}
        aria-label={`${buttonTitle(index, names)}: ${commandLabel(map[index])}`}
        data-held={held.includes(index) || undefined}
        data-idle={map[index] === undefined || undefined}
        onClick={() => onChoose(index)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onChoose(index);
        }}
      >
        {width ? <rect x={x} y={y} width={width} height="30" rx="15" /> : <circle cx={x} cy={y} r={stick ? 30 : 19} />}
        <text x={width ? x + width / 2 : x} y={width ? y + 15 : y}>{buttonPrint(index, names)}</text>
      </g>
    );
  };
  return (
    <svg className="orbit-pad-drawing" viewBox="0 0 560 360" role="group" aria-label="Controller">
      <path className="is-body" d="M150 84h260c62 0 98 44 112 116l18 104c10 52-48 78-82 38l-40-46H144l-40 46c-34 40-92 14-82-38l18-104c12-72 48-116 110-116Z" />
      <path className="is-cross" d="M198 198h24v20h20v24h-20v20h-24v-20h-20v-24h20z" />
      {[...LONG, ...STICKS, ...ROUND].map(key)}
    </svg>
  );
}
