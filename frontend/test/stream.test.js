'use strict';
/**
 * Test de la logique de flux du chat.
 *
 * Ces règles sont ce qui rend le streaming supportable : une seule écriture
 * par image d'animation, pas de défilement forcé quand l'élève a remonté, et
 * pas de réponse obsolète qui écrase la plus récente.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

let loadPromise;
const load = async () => {
  loadPromise ||= import('../src/lib/stream.ts');
  return loadPromise;
};

test('les fragments sont regroupés en une seule écriture par image', async () => {
  const { createBatcher } = await load();
  const frames = [];
  const written = [];

  const batcher = createBatcher(
    (text) => written.push(text),
    (callback) => {
      frames.push(callback);
      return frames.length;
    },
    () => {},
  );

  for (let i = 0; i < 50; i += 1) batcher.push('a');
  assert.equal(written.length, 0, 'rien n’est écrit avant la frame');
  assert.equal(frames.length, 1, 'une seule frame est demandée');

  frames[0]();
  assert.deepEqual(written, ['a'.repeat(50)], 'tout le tampon part en une fois');
});

test('un second lot de fragments attend la frame suivante', async () => {
  const { createBatcher } = await load();
  const frames = [];
  const written = [];

  const batcher = createBatcher(
    (text) => written.push(text),
    (callback) => {
      frames.push(callback);
      return frames.length;
    },
    () => {},
  );

  batcher.push('un ');
  batcher.push('deux');
  frames[0]();
  assert.deepEqual(written, ['un deux']);

  batcher.push(' trois');
  assert.equal(frames.length, 2);
  frames[1]();
  assert.deepEqual(written, ['un deux', ' trois']);
});

test('la fin de tour vide le tampon restant', async () => {
  const { createBatcher } = await load();
  const frames = [];
  const written = [];

  const batcher = createBatcher(
    (text) => written.push(text),
    (callback) => {
      frames.push(callback);
      return frames.length;
    },
    () => {},
  );

  batcher.push('dernier fragment');
  batcher.flush();
  assert.deepEqual(written, ['dernier fragment']);
  assert.equal(batcher.pending, false);
});

test('un fragment vide ne demande aucune frame', async () => {
  const { createBatcher } = await load();
  let scheduled = 0;
  const batcher = createBatcher(
    () => {},
    () => {
      scheduled += 1;
      return scheduled;
    },
    () => {},
  );
  batcher.push('');
  assert.equal(scheduled, 0);
  assert.equal(batcher.pending, false);
});

test('le fil ne descend plus dès que l’élève a remonté', async () => {
  const { shouldFollow } = await load();
  assert.equal(shouldFollow(0), true);
  assert.equal(shouldFollow(40), true);
  assert.equal(shouldFollow(200), false);
  assert.equal(shouldFollow(200, 400), true, 'la tolérance est réglable');
});

test('une réponse plus récente invalide la précédente', async () => {
  const { createTicket } = await load();
  const ticket = createTicket();
  const first = ticket.next();
  const second = ticket.next();
  assert.equal(first, 1);
  assert.equal(second, 2);
  assert.notEqual(first, ticket.current(), 'la première requête est périmée');
  assert.equal(second, ticket.current());
});
