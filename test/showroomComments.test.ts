import { describe, expect, it } from 'vitest';
import { COMMENTS_STORE, commentsText, countNotes, loadNotes, saveNotes, setNote, type ShowroomNotes } from '../src/showroomComments';

const TABS = ['walls', 'riders-today', 'mechs', 'tanks'];
const base = { tabName: '', name: '', fresh: false, order: 0 };

describe('the showroom comments', () => {
  it('copies them grouped by family, in the tabs order, the family first, empty ones left out', () => {
    const notes: ShowroomNotes = {};
    setNote(notes, { ...base, tab: 'mechs', tabName: 'Mechs', cell: 'mech-new', name: 'Strider', fresh: true, order: 4, text: 'too thin\nmake it heavier ' }, 't');
    setNote(notes, { ...base, tab: 'mechs', tabName: 'Mechs', cell: 'mech-old', name: 'Walker', order: 1, text: 'keep' }, 't');
    setNote(notes, { ...base, tab: 'mechs', tabName: 'Mechs', cell: '', text: 'more of these' }, 't');
    setNote(notes, { ...base, tab: 'walls', tabName: 'Smash walls', cell: 'wall:police', name: 'Police', order: 0, text: 'fine' }, 't');
    setNote(notes, { ...base, tab: 'riders-today', tabName: 'Riders: today', cell: 'Scrapper (7), rider: hood', name: 'Scrapper (7), rider: hood', fresh: true, text: 'yes' }, 't');
    setNote(notes, { ...base, tab: 'tanks', tabName: 'Heavy tanks', cell: 'tank', name: 'Tank', text: '   ' }, 't');
    expect(countNotes(notes)).toBe(5);
    expect(commentsText(notes, TABS, 'abc123', '2026-12-20')).toBe(
      [
        'Night Factor showroom comments: 5 comments, game build abc123, 2026-12-20',
        '',
        '== Smash walls (family=walls) ==',
        '- Police (NOW, wall:police)',
        '   fine',
        '',
        '== Riders: today (family=riders-today) ==',
        '- Scrapper (7), rider: hood (NEW)',
        '   yes',
        '',
        '== Mechs (family=mechs) ==',
        'The family as a whole:',
        '   more of these',
        '- Walker (NOW, mech-old)',
        '   keep',
        '- Strider (NEW, mech-new)',
        '   too thin',
        '   make it heavier',
      ].join('\n'),
    );
  });

  it('removes a comment written blank, and says when nothing changed', () => {
    const notes: ShowroomNotes = {};
    expect(setNote(notes, { ...base, tab: 'walls', cell: 'a', text: 'x' })).toBe(true);
    expect(setNote(notes, { ...base, tab: 'walls', cell: 'a', text: 'x' })).toBe(false);
    expect(setNote(notes, { ...base, tab: 'walls', cell: 'a', text: '' })).toBe(true);
    expect(notes).toEqual({});
    expect(commentsText(notes, TABS, 'dev', 'd')).toBe('Night Factor showroom comments: 0 comments, game build dev, d');
  });

  it('keeps them in storage, and survives storage that throws or holds rubbish', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const notes: ShowroomNotes = {};
    setNote(notes, { ...base, tab: 'walls', cell: 'a', text: 'kept' }, 't');
    expect(saveNotes(storage, notes)).toBe(true);
    expect(loadNotes(storage)).toEqual(notes);
    mem.set(COMMENTS_STORE, '{not json');
    expect(loadNotes(storage)).toEqual({});
    mem.set(COMMENTS_STORE, '[1,2]');
    expect(loadNotes(storage)).toEqual({});
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadNotes(broken)).toEqual({});
    expect(saveNotes(broken, notes)).toBe(false);
    expect(saveNotes(undefined, notes)).toBe(false);
  });
});
