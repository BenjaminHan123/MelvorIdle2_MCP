import assert from 'node:assert/strict';
import test from 'node:test';
import { dropEstimate, duration, formatDropChance, idleCombatCheck, incomeEstimate, trainingPlan } from '../src/lib/calculators.ts';

test('Auto Eat cannot save a hit that reaches zero HP', () => {
  assert.equal(idleCombatCheck(400, 25, 100).margin, 0);
  assert.equal(idleCombatCheck(400, 25, 101).margin, -1);
  assert.equal(idleCombatCheck(400, 100, 400).maximumSurvivableDamage, 399);
});

test('Auto Eat rounds midpoint HP to even', () => {
  assert.equal(idleCombatCheck(402, 25, 100).thresholdHp, 100);
  assert.equal(idleCombatCheck(406, 25, 102).thresholdHp, 102);
});

const smith = (remainingXp: number, stock: number) => trainingPlan({
  remainingXp, xpPerAction: 13, seconds: 6,
  materials: [{ name: 'Copper Bar', perAction: 2, stock }],
});

test('an achieved target requires no actions, inventory or time', () => {
  const result = smith(0, 0);
  assert.equal(result.actions, 0);
  assert.equal(result.seconds, 0);
  assert.equal(result.inputs[0].missing, 0);
});

test('exact XP threshold and bank coverage', () => {
  const result = smith(39, 6);
  assert.equal(result.actions, 3);
  assert.equal(result.earnedXp, 39);
  assert.equal(result.inputs[0].required, 6);
  assert.equal(result.inputs[0].missing, 0);
  assert.equal(result.fundedSeconds, 18);
});

test('one missing bar prevents the final full action', () => {
  const result = smith(39, 5);
  assert.equal(result.inputs[0].missing, 1);
  assert.equal(result.fundedActions, 2);
  assert.equal(result.fundedSeconds, 12);
});

test('count complete crafts, including recipes with multiple outputs', () => {
  const result = trainingPlan({
    remainingProducts: 24, productsPerAction: 10, xpPerAction: 3, seconds: 4,
    materials: [{ name: 'Stone', perAction: 2, stock: 8 }],
  });
  assert.equal(result.actions, 3);
  assert.equal(result.produced, 30);
  assert.equal(result.seconds, 12);
});

test('XP rounding handles decimal values and never drops the first action', () => {
  const fractional = (remainingXp: number, xpPerAction: number) => trainingPlan({ remainingXp, xpPerAction, seconds: 1, materials: [] });
  assert.equal(fractional(.3, .1).actions, 3);
  assert.equal(fractional(.0001, 1_000_000_000).actions, 1);
  assert.equal(fractional(39.01, 13).actions, 4);
});

const drops = (chance: number, attempts = 2) => dropEstimate({
  chance, attempts, quantity: 55, price: 1, costPerKill: 30, killsPerHour: 100,
});

test('drop probability boundaries and zero attempts', () => {
  assert.equal(drops(0).atLeastOne, 0);
  assert.equal(drops(1).atLeastOne, 1);
  assert.equal(drops(1, 0).atLeastOne, 0);
  assert.equal(drops(0.5).atLeastOne, 0.75);
});

test('display distinguishes a guaranteed drop from chance rounded to 100%', () => {
  const label = (chance: number, attempts: number) =>
    formatDropChance(chance, attempts, drops(chance, attempts).atLeastOne);

  assert.equal(label(0.5, 2), '75%');
  assert.equal(label(0.5, 30), '>99.999999%');
  assert.equal(label(0.5, 100), '>99.999999%');
  assert.equal(label(1e-10, 1), '<0.000001%');
  assert.equal(label(1e-8, 1), '0.000001%');
  assert.equal(label(0, 100), '0%');
  assert.equal(label(1, 0), '0%');
  assert.equal(label(1, 1), '100%');
});

test('expected quantities and negative net hourly income', () => {
  const result = drops(0.5);
  assert.equal(result.expected, 55);
  assert.equal(result.gross, 55);
  assert.equal(result.costs, 60);
  assert.equal(result.net, -5);
  assert.equal(result.hourlyNet, -250);
});

test('feather value per kill stays separate from other loot and direct coins', () => {
  const result = dropEstimate({ chance: 0.5, attempts: 2, quantity: 55, price: 1, costPerKill: 3, killsPerHour: null, directPerKill: 2, otherLootPerKill: 1 });
  assert.equal(result.selectedPerKill, 27.5);
  assert.equal(result.selectedSales, 55);
  assert.equal(result.direct, 4);
  assert.equal(result.otherLoot, 2);
  assert.equal(result.netPerKill, 27.5);
  assert.equal(result.hourlyNet, null);
});

test('income includes gathering time or the sale value of banked inputs', () => {
  const smelt = { activeSeconds: 250, units: 100, unitGp: 7, otherGp: 0, directGp: 0, costsGp: 0, goalGp: 5000 };
  const fromBank = incomeEstimate({ ...smelt, gatheringSeconds: 0, stockValue: 300 });
  assert.equal(fromBank.hourly, 5760);
  assert.equal(fromBank.goalSeconds, 3125);
  const selfGathered = incomeEstimate({ ...smelt, gatheringSeconds: 350, stockValue: 0 });
  assert.equal(selfGathered.hourly, 4200);
  assert.equal(incomeEstimate({ ...smelt, gatheringSeconds: 0, stockValue: 701 }).goalSeconds, null);
});

test('duration includes hours, minutes and seconds', () => {
  assert.equal(duration(2.5), '2.5s');
  assert.equal(duration(3661), '1h 1m 1s');
});
