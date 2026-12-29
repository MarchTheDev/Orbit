/** Every page is one press away in the sidebar, and listed once. */
import { PAGES, PLACE_GROUPS, neighbourPage } from '../src/data/places.ts';
import { checker } from './dom.mjs';

const { check, done } = checker();
check('the sidebar has three groups', PLACE_GROUPS.map((group) => group.label).join() === 'Browse,Track,Manage');
check('no page from before was lost',
  ['library', 'backlog', 'statistics', 'sessions', 'logs', 'album', 'storage', 'saves', 'settings'].every((page) => PAGES.includes(page)));
check('no page is listed twice', new Set(PAGES).size === PAGES.length);
check('the shoulder buttons walk every page and come round again',
  PAGES.reduce((page) => neighbourPage(page, 'right'), 'home') === 'home' && neighbourPage('home', 'left') === 'settings');
done();
