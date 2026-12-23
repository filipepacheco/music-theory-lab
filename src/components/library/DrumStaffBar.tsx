import type { ReactNode } from 'react';
import type {
  DrumNotationBar,
  NotationHead,
  NotationNote,
  NotationPlace,
  NotationRest,
} from '@/domain/drumNotation';
import { BAR_PAD_X } from '@/domain/drumGrid';

const LINE = 6;
const STAFF_TOP = 23;
const STAFF_BOTTOM = STAFF_TOP + LINE * 4;
const BEAM_Y = STAFF_BOTTOM + 11;
const BEAM_GAP = 3.2;
const BEAM_WIDTH = 2;
const HEIGHT = BEAM_Y + 4;
const TUPLET_HEIGHT = 7;
const HEAD_RX = 3.6;
const HEAD_RY = 2.6;
const CROSS = 2.7;
const CLEF_WIDTH = 11;
const METER_WIDTH = 9;
const HEAD_GAP = 1.5;
const GHOST_WIDTH = 5;

const INK = 'var(--color-text-primary)';
const STAFF_INK = 'var(--color-border-strong)';

/** The same places as the section groove chart. */
const PLACE_Y: Record<NotationPlace, number> = {
  crash: STAFF_TOP - LINE,
  chimbal: STAFF_TOP - LINE / 2,
  ride: STAFF_TOP,
  outros: STAFF_TOP,
  tomAgudo: STAFF_TOP + LINE / 2,
  tomMedio: STAFF_TOP + LINE,
  caixa: STAFF_TOP + LINE * 1.5,
  surdo: STAFF_TOP + LINE * 2.5,
  bumbo: STAFF_TOP + LINE * 3.5,
  pedal: STAFF_BOTTOM + LINE / 2,
};

export interface DrumStaffSigns {
  clef: boolean;
  meter: boolean;
}

export function drumStaffLead({ clef, meter }: DrumStaffSigns): number {
  return (clef ? CLEF_WIDTH : 0) + (meter ? METER_WIDTH : 0);
}

/** The heads of a note, with a neighbour of the head above put beside it. */
function placedHeads(note: NotationNote) {
  let lastY = -Infinity;
  let lastBeside = false;
  return note.pieces.map((head) => {
    const y = PLACE_Y[head.place];
    const beside = y - lastY <= LINE / 2 && !lastBeside;
    lastY = y;
    lastBeside = beside;
    return { head, y, beside };
  });
}

/** Units a beat needs so that the notes of a bar do not touch. */
export function drumStaffBeatWidth({ groups }: DrumNotationBar): number {
  const notes = groups.flatMap((group) => group.notes);
  let needed = 0;
  for (let i = 1; i < notes.length; i += 1) {
    const before = notes[i - 1];
    const isGhost = (head: NotationHead) => head.dynamic === 'ghost';
    const width =
      HEAD_RX * 2 +
      HEAD_GAP +
      (placedHeads(before).some(({ beside }) => beside) ? HEAD_RX * 2 : 0) +
      (before.dotted ? 3 : 0) +
      (before.pieces.some(isGhost) ? GHOST_WIDTH / 2 : 0) +
      (notes[i].pieces.some(isGhost) ? GHOST_WIDTH / 2 : 0);
    needed = Math.max(needed, width / (notes[i].beat - before.beat));
  }
  return needed;
}

interface Props extends DrumStaffSigns {
  notation: DrumNotationBar;
  beatWidth: number;
}

/** One bar of standard drum notation, for the PDF. */
export default function DrumStaffBar({
  notation,
  beatWidth,
  clef,
  meter,
}: Props) {
  const { beatCount, groups, rests } = notation;
  const lead = drumStaffLead({ clef, meter });
  const width = BAR_PAD_X * 2 + lead + beatCount * beatWidth;
  const height =
    HEIGHT + (groups.some(({ tuplet }) => tuplet) ? TUPLET_HEIGHT : 0);
  const noteX = (beat: number) => BAR_PAD_X + lead + HEAD_RX + beat * beatWidth;
  const meterX = (clef ? CLEF_WIDTH : 0) + METER_WIDTH / 2 + 2;
  return (
    <div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {Array.from({ length: 5 }, (_, line) => (
          <line
            key={line}
            data-staff-line
            x1={0}
            x2={width}
            y1={STAFF_TOP + line * LINE}
            y2={STAFF_TOP + line * LINE}
            stroke={STAFF_INK}
            strokeWidth={0.5}
          />
        ))}
        {clef &&
          [4, 7.5].map((x) => (
            <rect
              key={x}
              data-clef
              x={x}
              y={STAFF_TOP + LINE}
              width={1.8}
              height={LINE * 2}
              fill={INK}
            />
          ))}
        {meter &&
          [beatCount, 4].map((value, index) => (
            <text
              key={index}
              data-meter
              x={meterX}
              y={STAFF_TOP + LINE * (index === 0 ? 1 : 3)}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={14}
              fontWeight={700}
              fill={INK}
            >
              {value}
            </text>
          ))}
        {rests.map((rest) => (
          <Rest
            key={rest.beat}
            rest={rest}
            x={
              rest.value === 'bar'
                ? lead + (width - lead) / 2
                : noteX(rest.beat)
            }
          />
        ))}
        {groups.map((group) => (
          <g key={group.start} data-beam-group>
            {group.notes.map((note, index) => (
              <Note
                key={note.beat}
                note={note}
                x={noteX(note.beat)}
                beams={
                  <Beams notes={group.notes} index={index} noteX={noteX} />
                }
              />
            ))}
            {group.tuplet !== undefined && (
              <text
                data-tuplet
                x={
                  (noteX(group.notes[0].beat) +
                    noteX(group.notes[group.notes.length - 1].beat)) /
                    2 -
                  HEAD_RX
                }
                y={HEIGHT + 2.5}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={8}
                fill={INK}
              >
                {group.tuplet}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** The stem goes down from the left side of the heads. */
const stemX = (x: number) => x - HEAD_RX + 0.4;

function Note({
  note,
  x,
  beams,
}: {
  note: NotationNote;
  x: number;
  beams: ReactNode;
}) {
  const heads = placedHeads(note);
  const top = heads[0].y;
  const open = note.pieces.some((head) => head.open);
  const accent = note.pieces.some((head) => head.dynamic === 'accent');
  return (
    <g data-note={note.beat}>
      <line
        x1={stemX(x)}
        x2={stemX(x)}
        y1={top}
        y2={BEAM_Y + BEAM_WIDTH / 2}
        stroke={INK}
        strokeWidth={0.9}
      />
      {beams}
      {heads.map(({ head, y, beside }) => {
        const headX = beside ? x + HEAD_RX * 2 - 0.4 : x;
        return (
          <g key={head.place} data-place={head.place}>
            {head.place === 'crash' && (
              <line
                data-ledger
                x1={headX - HEAD_RX - 1.5}
                x2={headX + HEAD_RX + 1.5}
                y1={y}
                y2={y}
                stroke={STAFF_INK}
                strokeWidth={0.5}
              />
            )}
            <Head head={head} x={headX} y={y} />
            {head.dynamic === 'ghost' &&
              [-1, 1].map((side) => (
                <path
                  key={side}
                  data-ghost
                  d={`M ${headX + side * 4.4} ${y - 3} Q ${headX + side * 6.6} ${y} ${headX + side * 4.4} ${y + 3}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={0.8}
                />
              ))}
            {note.dotted && (
              <circle
                data-dot
                cx={headX + HEAD_RX + 2}
                cy={y % LINE === STAFF_TOP % LINE ? y - 1.5 : y}
                r={0.9}
                fill={INK}
              />
            )}
          </g>
        );
      })}
      {open && (
        <circle
          data-open
          cx={x}
          cy={top - 6}
          r={1.8}
          fill="none"
          stroke={INK}
          strokeWidth={0.8}
        />
      )}
      {accent && (
        <path
          data-accent
          d={`M ${x - 2.8} ${top - (open ? 12 : 8)} l 5.6 1.8 l -5.6 1.8`}
          fill="none"
          stroke={INK}
          strokeWidth={0.9}
        />
      )}
    </g>
  );
}

function Head({ head, x, y }: { head: NotationHead; x: number; y: number }) {
  if (head.place === 'ride') {
    return (
      <polygon
        points={`${x},${y - 3.2} ${x + HEAD_RX},${y} ${x},${y + 3.2} ${x - HEAD_RX},${y}`}
        fill={head.variant ? INK : 'var(--color-bg-card)'}
        stroke={INK}
        strokeWidth={1}
      />
    );
  }
  if (head.place === 'outros') {
    return (
      <polygon
        points={`${x},${y - 3} ${x + HEAD_RX},${y + 2.6} ${x - HEAD_RX},${y + 2.6}`}
        fill={INK}
      />
    );
  }
  const cross =
    head.place === 'crash' ||
    head.place === 'chimbal' ||
    head.place === 'pedal' ||
    head.variant;
  return cross ? (
    <path
      d={`M ${x - CROSS} ${y - CROSS} L ${x + CROSS} ${y + CROSS} M ${x + CROSS} ${y - CROSS} L ${x - CROSS} ${y + CROSS}`}
      stroke={INK}
      strokeWidth={1.2}
      strokeLinecap="round"
    />
  ) : (
    <ellipse
      cx={x}
      cy={y}
      rx={HEAD_RX}
      ry={HEAD_RY}
      transform={`rotate(-20 ${x} ${y})`}
      fill={INK}
    />
  );
}

/** The beams from one note to the next, or the flags of a note alone. */
function Beams({
  notes,
  index,
  noteX,
}: {
  notes: NotationNote[];
  index: number;
  noteX: (beat: number) => number;
}) {
  const note = notes[index];
  const before = notes[index - 1]?.beams ?? 0;
  const after = notes[index + 1]?.beams ?? 0;
  const x = stemX(noteX(note.beat));
  return Array.from({ length: note.beams }, (_, level) => {
    const y = BEAM_Y - level * BEAM_GAP;
    if (before === 0 && after === 0) {
      return (
        <path
          key={level}
          data-flag
          d={`M ${x} ${y} q 4.5 -1.5 4.5 -6`}
          fill="none"
          stroke={INK}
          strokeWidth={1.2}
        />
      );
    }
    if (after <= level && before > level) return null;
    const end =
      after > level
        ? stemX(noteX(notes[index + 1].beat))
        : // A short beam that points to the note it belongs with.
          x + (before > 0 ? -4 : 4);
    return (
      <line
        key={level}
        data-beam
        x1={x}
        x2={end}
        y1={y}
        y2={y}
        stroke={INK}
        strokeWidth={BEAM_WIDTH}
      />
    );
  });
}

function Rest({ rest, x }: { rest: NotationRest; x: number }) {
  const middle = STAFF_TOP + LINE * 2;
  if (rest.value === 'bar') {
    return (
      <rect
        data-rest="bar"
        x={x - 4}
        y={STAFF_TOP + LINE}
        width={8}
        height={3}
        fill={INK}
      />
    );
  }
  return (
    <g data-rest={rest.value} fill="none" stroke={INK} strokeWidth={1.1}>
      {rest.value === 0 ? (
        <path
          d={`M ${x - 1.5} ${middle - 7} l 3.5 4.5 l -3 3.5 l 3.5 4.5 q -4.5 -1.5 -2 3`}
        />
      ) : (
        <>
          <path
            d={`M ${x + 2.5} ${middle - 4} L ${x - 0.5} ${middle + 3 + rest.value * 3}`}
          />
          {Array.from({ length: rest.value }, (_, i) => (
            <g key={i}>
              <circle
                cx={x - 2.2}
                cy={middle - 3.5 + i * 4}
                r={1.1}
                fill={INK}
              />
              <path
                d={`M ${x - 2.2} ${middle - 2.6 + i * 4} q 2.5 1 ${4.4 - i * 1.4} -1.2`}
              />
            </g>
          ))}
        </>
      )}
      {rest.dotted && (
        <circle cx={x + 5} cy={middle - 3} r={0.9} fill={INK} stroke="none" />
      )}
    </g>
  );
}
