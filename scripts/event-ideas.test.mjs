import test from 'node:test';
import assert from 'node:assert/strict';
import { WANTED, bestQuestion, choose, resultMoment, toIdea } from './event-ideas.mjs';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const market = (question, yes, more = {}) => ({
  question, active: true, closed: false, outcomes: '["Yes", "No"]', outcomePrices: JSON.stringify([String(yes), String(1 - yes)]), ...more,
});
const event = (title, markets, more = {}) => ({ id: title, title, slug: 'x', endDate: '2027-01-13T04:00:00Z', volume: 10, markets, ...more });

test('the question nearest 50 % is taken; closed, one-sided and non YES/NO ones are not', () => {
  const e = event('x', [
    market('closed', 0.5, { closed: true }),
    market('not open yet', 0.5, { active: false }),
    market('teams', 0.5, { outcomes: '["A", "B"]' }),
    market('nearly sure', 0.97),
    market('far', 0.2),
    market('near', 0.6),
    market('no price', 0.5, { outcomePrices: undefined }),
  ]);
  assert.equal(bestQuestion(e).market.question, 'near');
  assert.equal(bestQuestion(event('x', [market('sure', 0.96)])), null);
});

test('the result moment is read from the rules', () => {
  assert.equal(resultMoment('currently scheduled to be released on January 13, 2027, at 8:30 AM ET. More'), 'January 13, 2027, at 8:30 AM ET');
  assert.equal(resultMoment('meeting scheduled for January 26-27, 2027 according to'), 'January 26-27, 2027');
  assert.equal(resultMoment('scheduled for February 3 and February 4, 2027, as listed'), 'February 4, 2027');
  assert.equal(resultMoment('nothing about dates'), null);
  assert.equal(resultMoment(undefined), null);
});

test('settlement A only for a price with a Chainlink feed on Arc', () => {
  const a = toIdea(event('Bitcoin above ___ on December 29?', [market('q', 0.4)], { endDate: '2026-12-29T17:00:00Z' }), NOW);
  assert.equal(a.settlement, 'A');
  assert.match(a.feed, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(toIdea(event('Dogecoin above ___ on December 29?', [market('q', 0.4)]), NOW), null);
  const b = toIdea(event('Fed Decision in January?', [market('q', 0.4)]), NOW);
  assert.equal(b.settlement, 'B');
  assert.equal(b.feed, null);
});

test('too soon, too late and "by a date" questions are left out', () => {
  const q = [market('q', 0.4)];
  assert.equal(toIdea(event('Fed Decision in January?', q, { endDate: '2026-12-24T00:00:00Z' }), NOW), null);
  assert.equal(toIdea(event('Fed Decision in March?', q, { endDate: '2027-02-07T00:00:00Z' }), NOW), null);
  assert.equal(toIdea(event('Next Gemini model released by...?', q), NOW), null);
});

test('choose: one per group, all topics, never more than asked for', () => {
  const idea = (topic, group, yes, volume) => ({ topic, group, yes, volume, end: '2027' });
  const many = Array.from({ length: 30 }, (_, i) => idea('Economy and markets', `e${i}`, 0.5, 1000 + i));
  const out = choose([...many, idea('News', 'n', 0.9, 1), idea('News', 'n', 0.6, 1), idea('AI', 'a', 0.5, 1), idea('Crypto', 'c', 0.5, 1)]);
  assert.equal(out.length, WANTED);
  assert.deepEqual([...new Set(out.map((i) => i.topic))], ['Crypto', 'AI', 'Economy and markets', 'News']);
  assert.equal(out.find((i) => i.group === 'n').yes, 0.6);
});
