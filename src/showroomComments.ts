/**
 * The showroom's comments (Ed, 2026-12-20: "can you make it so I can write comments on the showroom then copy them
 * out"): one comment for each family as a whole and one for each model (each kit on the riders' tabs), kept on the
 * device (localStorage, `nightfactor.showroom.comments.v1`), and copied out as one plain-text block grouped by family.
 * The page's side of it (the boxes, *Copy comments*, *Clear all*) is in `showroom.ts`; this file holds what can be
 * tested without a browser (test/showroomComments.test.ts).
 */

export interface ShowroomNote {
  text: string;
  /** the tab (family) it is on, and that tab's name as shown */
  tab: string;
  tabName: string;
  /** the model's stable id on that tab, or '' for the family as a whole */
  cell: string;
  /** the model's name as shown, and whether it is NEW (not in the game) */
  name: string;
  fresh: boolean;
  /** its place on the tab, for the order of the copied text */
  order: number;
  at: string;
}
export type ShowroomNotes = Record<string, ShowroomNote>;

export const COMMENTS_STORE = 'nightfactor.showroom.comments.v1';
export const noteKey = (tab: string, cell: string) => `${tab}|${cell}`;

export function loadNotes(storage: Pick<Storage, 'getItem'> | undefined): ShowroomNotes {
  try {
    const raw = storage?.getItem(COMMENTS_STORE);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNotes(storage: Pick<Storage, 'setItem'> | undefined, notes: ShowroomNotes): boolean {
  try {
    if (!storage) return false;
    storage.setItem(COMMENTS_STORE, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

/** Set (or, when blank, remove) one comment; true when anything changed. */
export function setNote(notes: ShowroomNotes, note: Omit<ShowroomNote, 'at'>, at = new Date().toISOString()): boolean {
  const k = noteKey(note.tab, note.cell);
  if ((notes[k]?.text ?? '') === note.text) return false;
  if (note.text.trim()) notes[k] = { ...note, at };
  else delete notes[k];
  return true;
}

export const countNotes = (notes: ShowroomNotes) => Object.values(notes).filter((n) => n.text.trim()).length;

/**
 * The comments as one plain-text block, ready to paste to the coordinator: a family at a time (in `tabs` order, any
 * other after), its name, then the comment on the family as a whole, then each model's name (NOW or NEW, and its id
 * where that is not its name) and comment, in the tab's order. Empty comments are left out.
 */
export function commentsText(notes: ShowroomNotes, tabs: string[], build: string, date = new Date().toISOString().slice(0, 10)): string {
  const list = Object.values(notes).filter((n) => n.text.trim());
  const rank = (t: string) => (tabs.includes(t) ? tabs.indexOf(t) : tabs.length);
  list.sort((a, b) => rank(a.tab) - rank(b.tab) || a.tab.localeCompare(b.tab) || (a.cell ? 1 : 0) - (b.cell ? 1 : 0) || a.order - b.order);
  const head = `Night Factor showroom comments: ${list.length} comment${list.length === 1 ? '' : 's'}, game build ${build}, ${date}`;
  const out = [head];
  let tab = '';
  const indent = (s: string, pad: string) => s.trim().split('\n').map((l) => `${pad}${l.trimEnd()}`).join('\n');
  for (const n of list) {
    if (n.tab !== tab) {
      tab = n.tab;
      out.push('', `== ${n.tabName} (family=${n.tab}) ==`);
    }
    if (!n.cell) out.push('The family as a whole:', indent(n.text, '   '));
    else out.push(`- ${n.name} (${n.fresh ? 'NEW' : 'NOW'}${n.cell === n.name ? '' : `, ${n.cell}`})`, indent(n.text, '   '));
  }
  return out.join('\n');
}
