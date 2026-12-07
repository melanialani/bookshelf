import { suite, test, assert } from './harness.js';
import { statusPatch, finishedAtFor, mergeSettings } from '../js/state.js';

suite('state');

test('finishing a book records the date once', 'positive', () => {
  assert.equal(finishedAtFor({}, 'finished', 1000), 1000);
  assert.equal(finishedAtFor({ finishedAt: 500 }, 'finished', 1000), 500, 'keeps the first finish date');
  assert.equal(statusPatch({ progress: 1 }, 'finished').status, 'finished');
  assert.ok(statusPatch({ progress: 1 }, 'finished').finishedAt > 0);
});

test('a book that is not finished has no finish date', 'negative', () => {
  assert.equal(finishedAtFor({ finishedAt: 500 }, 'reading'), null);
  assert.equal(statusPatch({ finishedAt: 500, progress: 1 }, 'unread').finishedAt, null);
  assert.equal(statusPatch({ finishedAt: 500 }, 'unread').progress, 0);
});

test('covers are blurred by default, also for settings saved before the option existed', 'positive', () => {
  assert.equal(mergeSettings(null).blurCovers, true);
  assert.equal(mergeSettings({ coverMode: 'thumb', libraryView: 'list' }).blurCovers, true);
  assert.equal(mergeSettings({ libraryView: 'list' }).libraryView, 'list', 'keeps the other saved values');
});

test('a saved choice to show covers unblurred is kept', 'negative', () => {
  assert.equal(mergeSettings({ blurCovers: false }).blurCovers, false);
});
