import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race.js';

const types = events => events.map(e => e.type);
const pass = (lane, t) => ({ lane, t });

/** Startar ett race och kör fram till KÖR vid t = 4000. */
function running(laps) {
  const race = createRace({ laps });
  race.start(0);
  race.tick(1000, 1000);
  for (const t of [2000, 3000]) race.tick(t, 0);
  assert.deepEqual(types(race.tick(4000, 0)), ['go']);
  return race;
}

test('väntar tills bilden varit stilla i en sekund', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  assert.equal(race.snapshot().phase, 'ready');
  assert.deepEqual(race.tick(900, 900), []);
  assert.deepEqual(race.tick(1000, 1000), [{ type: 'count', n: 3 }]);
  assert.equal(race.snapshot().phase, 'countdown');
});

test('gammal stillhet från före starttrycket räknas inte', () => {
  const race = createRace({ laps: 3 });
  race.start(5000);
  assert.deepEqual(race.tick(5100, 4000), []);
  assert.deepEqual(types(race.tick(6000, 4900)), ['count']);
});

test('säger till en gång om bilden inte blir stilla på 10 s', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  assert.deepEqual(race.tick(9999, 100), []);
  assert.equal(race.snapshot().notStill, false);
  assert.deepEqual(race.tick(10000, 100), [{ type: 'notStill' }]);
  assert.equal(race.snapshot().notStill, true);
  assert.deepEqual(race.tick(11000, 100), []);
  assert.deepEqual(types(race.tick(12000, 1000)), ['count']);
});

test('räknar 3, 2, 1, KÖR med en sekund emellan', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  const seen = [];
  for (let t = 1000; t <= 5000; t += 100) for (const e of race.tick(t, 1000)) seen.push([t, e.type, e.n]);
  assert.deepEqual(seen, [[1000, 'count', 3], [2000, 'count', 2], [3000, 'count', 1], [4000, 'go', undefined]]);
  assert.equal(race.snapshot().phase, 'running');
});

test('varv räknas ner efter startpassagen', () => {
  const race = running(3);
  assert.deepEqual(race.passages([pass(1, 4100)], 4150), [{ type: 'started', lane: 1 }]);
  assert.equal(race.snapshot().lanes[1].left, 3);
  assert.deepEqual(race.passages([pass(1, 6200)], 6250),
    [{ type: 'lap', lane: 1, left: 2, lapTime: 2100, leader: true, decided: false }]);
  assert.equal(race.snapshot().lanes[1].left, 2);
  assert.equal(race.snapshot().lanes[2].left, 3);
});

test('leader är bara den som har färre varv kvar', () => {
  const race = running(5);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  const lap = (lane, t) => race.passages([pass(lane, t)], t)[0].leader;
  assert.deepEqual([lap(1, 6000), lap(2, 6500), lap(2, 8000), lap(1, 8500)], [true, false, true, false]);
});

test('snabbaste varv är det kortaste, och tiden KÖR till startpassage räknas inte', () => {
  const race = running(5);
  race.passages([pass(1, 4050)], 4100);
  assert.equal(race.snapshot().lanes[1].fastest, null);
  race.passages([pass(1, 6550)], 6600);
  race.passages([pass(1, 8650)], 8700);
  race.passages([pass(1, 11000)], 11050);
  assert.equal(race.snapshot().lanes[1].fastest, 2100);
});

test('passage före KÖR är tjuvstart och meddelas efter 300 ms', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  race.tick(1000, 1000);
  assert.deepEqual(race.passages([pass(2, 1500)], 1550), []);
  assert.deepEqual(race.tick(1849, 0), []);
  assert.deepEqual(race.tick(1850, 0), [{ type: 'falseStart', lanes: [2] }]);
  assert.equal(race.snapshot().phase, 'falseStart');
  assert.deepEqual(race.tick(5000, 0), []);
});

test('passage före KÖR som rapporteras efter KÖR är tjuvstart', () => {
  const race = running(3);
  assert.deepEqual(race.passages([pass(1, 3990)], 4060), []);
  assert.deepEqual(race.tick(4360, 0), [{ type: 'falseStart', lanes: [1] }]);
});

test('nedräkningen tystnar direkt vid tjuvstart', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  race.tick(1000, 1000);
  race.passages([pass(1, 1900)], 1950);
  assert.deepEqual(race.tick(2000, 0), []);
  assert.deepEqual(types(race.tick(2250, 0)), ['falseStart']);
});

test('båda tjuvstartar inom 300 ms', () => {
  const race = running(3);
  race.passages([pass(2, 3900)], 4010);
  race.passages([pass(1, 3950)], 4200);
  assert.deepEqual(race.tick(4310, 0), [{ type: 'falseStart', lanes: [1, 2] }]);
});

test('den som startar rätt dras inte in i den andras tjuvstart', () => {
  const race = running(3);
  race.passages([pass(2, 3900)], 4010);
  assert.deepEqual(race.passages([pass(1, 4100)], 4200), []);
  assert.deepEqual(race.tick(4310, 0), [{ type: 'falseStart', lanes: [2] }]);
});

test('passage medan appen väntar på stillhet är ingen tjuvstart', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  assert.deepEqual(race.passages([pass(1, 500)], 550), []);
  assert.deepEqual(race.tick(900, 300), []);
  assert.equal(race.snapshot().phase, 'ready');
});

test('en passage från före nedräkningen som rapporteras sent är ingen tjuvstart', () => {
  const race = createRace({ laps: 3 });
  race.start(0);
  race.tick(1000, 1000);
  race.passages([pass(1, 900)], 1100);
  assert.deepEqual(types(race.tick(2000, 0)), ['count']);
});

test('först till noll vinner, den andra får köra klart', () => {
  const race = running(2);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 6100)], 6150);
  race.passages([pass(2, 6300)], 6350);
  assert.deepEqual(types(race.passages([pass(1, 8100)], 8150)), ['lap', 'finish', 'win']);
  let s = race.snapshot();
  assert.deepEqual([s.phase, s.winners, s.lanes[1].total, s.lanes[2].left], ['running', [1], 4100, 1]);
  assert.deepEqual(types(race.passages([pass(2, 8400)], 8450)), ['lap', 'finish', 'over']);
  s = race.snapshot();
  assert.deepEqual([s.phase, s.winners, s.lanes[2].total], ['finished', [1], 4400]);
});

test('mål i samma bildruta är oavgjort', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4100)], 4150);
  const events = race.passages([pass(1, 6100), pass(2, 6100)], 6150);
  assert.deepEqual(events.filter(e => e.type === 'win'), [{ type: 'win', lanes: [1, 2] }]);
  assert.deepEqual(race.snapshot().winners, [1, 2]);
  assert.equal(race.snapshot().phase, 'finished');
});

test('mål tätt efter varandra i samma anrop har en vinnare', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4100)], 4150);
  race.passages([pass(2, 6100), pass(1, 6117)], 6150);
  assert.deepEqual(race.snapshot().winners, [2]);
});

test('lopp på ett varv', () => {
  const race = running(1);
  assert.deepEqual(types(race.passages([pass(2, 4100)], 4150)), ['started']);
  const events = race.passages([pass(2, 6000)], 6050);
  assert.deepEqual(types(events), ['lap', 'finish', 'win', 'over']);
  assert.equal(events[0].left, 0);
});

test('en ensam bil: racet är slut direkt när den går i mål', () => {
  const race = running(1);
  race.passages([pass(1, 4100)], 4150);
  race.passages([pass(1, 6100)], 6150);
  assert.equal(race.snapshot().phase, 'finished');
});

test('racet slutar 20 s efter vinnaren om den andra inte kommer i mål', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 6100)], 6150);
  assert.deepEqual(race.tick(26099, 0), []);
  assert.deepEqual(race.tick(26100, 0), [{ type: 'over' }]);
  assert.equal(race.snapshot().lanes[2].total, null);
});

test('passager efter mål ändrar inget', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 6100)], 6150);
  assert.deepEqual(race.passages([pass(1, 8100)], 8150), []);
  race.passages([pass(2, 9000)], 9050);
  const before = race.snapshot();
  assert.deepEqual(race.passages([pass(1, 10000), pass(2, 11000)], 11050), []);
  assert.deepEqual(race.snapshot(), before);
});

test('avbrott och omstart nollställer allt', () => {
  const race = running(2);
  race.passages([pass(1, 4100)], 4150);
  race.passages([pass(1, 6100)], 6150);
  race.cancel();
  assert.equal(race.snapshot().phase, 'cancelled');
  assert.deepEqual(race.tick(7000, 0), []);
  assert.deepEqual(race.passages([pass(1, 8100)], 8150), []);
  race.start(9000);
  const fresh = createRace({ laps: 2 });
  fresh.start(9000);
  assert.deepEqual(race.snapshot(), fresh.snapshot());
});

test('omstart efter tjuvstart fungerar', () => {
  const race = running(2);
  race.passages([pass(1, 3900)], 4010);
  race.tick(4310, 0);
  race.start(5000);
  race.tick(6000, 1000);
  race.tick(7000, 0); race.tick(8000, 0);
  assert.deepEqual(types(race.tick(9000, 0)), ['go']);
  assert.deepEqual(types(race.passages([pass(1, 9100)], 9150)), ['started']);
});

test('vinnaren väntar på en påbörjad passage som började tidigare', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  assert.deepEqual(types(race.passages([pass(1, 7083)], 7500, 7000)), ['lap', 'finish']);
  assert.deepEqual(race.snapshot().winners, []);
  assert.deepEqual(race.tick(7600, 0, 7000), []);
  const events = race.passages([pass(2, 7000)], 7800, null);
  assert.deepEqual(events.find(e => e.type === 'win'), { type: 'win', lanes: [2] });
  assert.equal(events.at(-1).type, 'over');
});

test('vinnaren utses när den påbörjade passagen inte blev något', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 7083)], 7500, 7000);
  assert.deepEqual(race.tick(7600, 0, null), [{ type: 'win', lanes: [1] }]);
});

test('vinnaren väntar inte på en bil som har flera varv kvar', () => {
  const race = running(2);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 6100)], 6150);
  assert.ok(types(race.passages([pass(1, 8100)], 8150, 8000)).includes('win'));
});

test('dött lopp som rapporteras var för sig är oavgjort', () => {
  const race = running(1);
  race.passages([pass(1, 4100), pass(2, 4100)], 4150);
  race.passages([pass(1, 6100)], 6700, 6100);
  race.passages([pass(2, 6100)], 6800, null);
  assert.deepEqual(race.snapshot().winners, [1, 2]);
});

test('varv efter att vinnaren utsetts är märkta', () => {
  const race = running(2);
  race.passages([pass(1, 4100), pass(2, 4200)], 4250);
  race.passages([pass(1, 6100)], 6150);
  race.passages([pass(1, 8100)], 8150);
  assert.equal(race.passages([pass(2, 9000)], 9050)[0].decided, true);
});
