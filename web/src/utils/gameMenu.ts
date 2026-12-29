import { CalendarDays, Check, Eye, EyeOff, FolderOpen, Info, MoveRight, Pencil, Play, Square, Heart, Trash2, X } from 'lucide-react';
import type { MenuItem } from '../components/ui/ContextMenu';
import { STATUS_OPTIONS } from '../data/status';
import type { Game } from '../types';

export interface GameActions {
  open: (id: string) => void;
  edit: (id: string, hideLaunchSettings?: boolean) => void;
  update: (id: string, patch: Partial<Game>) => void;
  start: (game: Game) => void;
  stop: () => void;
  move: (id: string) => void;
  reveal: (folder: string) => void;
  remove: (id: string) => void;
  leaveBacklog: (game: Game) => void;
  setDate: (id: string) => void;
}

const favorite = (game: Game, actions: GameActions): MenuItem => ({
  label: game.favorite ? 'Remove from favorites' : 'Add to favorites',
  icon: Heart,
  onSelect: () => actions.update(game.id, { favorite: !game.favorite }),
});

/** What can be done to a game that is being decided on. Nothing starts it. */
export function backlogMenu(game: Game, actions: GameActions, { opened = false, readOnly = false } = {}): MenuItem[] {
  return [
    { kind: 'label', label: game.title },
    ...(opened ? [] : [{ label: 'Open', icon: Info, onSelect: () => actions.open(game.id) }]),
    ...(readOnly ? [] : [
      { label: 'Edit game…', icon: Pencil, onSelect: () => actions.edit(game.id, true) },
      { label: 'Set release date…', icon: CalendarDays, onSelect: () => actions.setDate(game.id) },
      { kind: 'sep' as const },
      ...STATUS_OPTIONS
        .filter(({ value }) => value !== game.status)
        .map(({ value: status, label }) => ({ label: `Move to ${label}`, onSelect: () => actions.update(game.id, { status }) })),
      game.planned
        ? { label: 'Mark as owned', icon: Check, onSelect: () => actions.update(game.id, { planned: false, status: 'backlog' }) }
        : { label: 'Mark as not owned', icon: X, onSelect: () => actions.update(game.id, { planned: true, status: 'backlog' }) },
    ]),
    { kind: 'sep' },
    favorite(game, actions),
    { kind: 'sep' },
    { label: 'Remove from Backlog', icon: Trash2, danger: true, onSelect: () => actions.leaveBacklog(game) },
  ];
}

/** What can be done to a game in the library. */
export function libraryMenu(game: Game, actions: GameActions, { opened = false, running = false } = {}): MenuItem[] {
  const folder = game.installDir;
  return [
    { kind: 'label', label: game.title },
    ...(opened ? [] : [
      { label: 'Open', icon: Info, onSelect: () => actions.open(game.id) },
      running
        ? { label: 'Stop session', icon: Square, onSelect: actions.stop }
        : { label: 'Play', icon: Play, onSelect: () => actions.start(game) },
      { kind: 'sep' as const },
    ]),
    { label: 'Edit game…', icon: Pencil, onSelect: () => actions.edit(game.id) },
    ...(opened ? [] : [favorite(game, actions)]),
    {
      label: game.hidden ? 'Show in library' : 'Hide from library',
      icon: game.hidden ? Eye : EyeOff,
      onSelect: () => actions.update(game.id, { hidden: !game.hidden }),
    },
    { kind: 'sep' },
    { label: 'Move to another folder…', icon: MoveRight, disabled: !folder, onSelect: () => actions.move(game.id) },
    { label: 'Show in file manager', icon: FolderOpen, disabled: !folder, onSelect: () => actions.reveal(folder ?? '') },
    { kind: 'sep' },
    { label: 'Remove from library…', icon: Trash2, danger: true, onSelect: () => actions.remove(game.id) },
  ];
}
