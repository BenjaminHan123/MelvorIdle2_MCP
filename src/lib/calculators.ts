type Material = { name: string; perAction: number; stock: number };

export function trainingPlan({
  remainingXp = 0, remainingProducts = 0, xpPerAction, productsPerAction = 1, seconds, materials,
}: {
  remainingXp?: number;
  remainingProducts?: number;
  xpPerAction: number;
  productsPerAction?: number;
  seconds: number;
  materials: Material[];
}) {
  const ratio = Math.max(remainingXp / xpPerAction, remainingProducts / productsPerAction);
  const rounded = Math.round(ratio);
  const actions = rounded > 0 && Math.abs(rounded - ratio) <= 2 * Number.EPSILON * rounded
    ? rounded : Math.ceil(ratio);
  const inputs = materials.map(material => {
    const required = actions * material.perAction;
    return { ...material, required, missing: Math.max(0, required - material.stock) };
  });
  const fundedActions = Math.min(actions, ...inputs.map(material => Math.floor(material.stock / material.perAction)));
  return {
    actions, inputs, fundedActions,
    seconds: actions * seconds, fundedSeconds: fundedActions * seconds,
    earnedXp: actions * xpPerAction, produced: actions * productsPerAction,
  };
}

export function dropEstimate({
  chance, attempts, quantity, price, costPerKill, killsPerHour, directPerKill = 0, otherLootPerKill = 0,
}: {
  chance: number;
  attempts: number;
  quantity: number;
  price: number;
  costPerKill: number;
  killsPerHour: number | null;
  directPerKill?: number;
  otherLootPerKill?: number;
}) {
  const atLeastOne = attempts === 0 ? 0 : chance === 1 ? 1 : -Math.expm1(attempts * Math.log1p(-chance));
  const expected = chance * quantity * attempts;
  const selectedPerKill = chance * quantity * price;
  const grossPerKill = selectedPerKill + directPerKill + otherLootPerKill;
  const gross = grossPerKill * attempts;
  const costs = attempts * costPerKill;
  const hourlyGross = killsPerHour === null ? null : killsPerHour * grossPerKill;
  const hourlyCost = killsPerHour === null ? null : killsPerHour * costPerKill;
  return {
    atLeastOne, expected, gross, costs, net: gross - costs, hourlyGross, hourlyCost,
    selectedPerKill, selectedSales: expected * price, direct: directPerKill * attempts,
    otherLoot: otherLootPerKill * attempts, netPerKill: grossPerKill - costPerKill,
    hourlyNet: hourlyGross === null || hourlyCost === null ? null : hourlyGross - hourlyCost,
  };
}

export function incomeEstimate({ activeSeconds, gatheringSeconds, unitGp, units, directGp, otherGp, costsGp, stockValue, goalGp }: {
  activeSeconds: number; gatheringSeconds: number; unitGp: number; units: number; directGp: number;
  otherGp: number; costsGp: number; stockValue: number; goalGp: number;
}) {
  const seconds = activeSeconds + gatheringSeconds;
  const proceeds = units * unitGp + otherGp + directGp;
  const costs = costsGp + stockValue;
  const net = proceeds - costs;
  const hourly = net * 3600 / seconds;
  const goalSeconds = goalGp === 0 ? 0 : hourly > 0 ? goalGp * seconds / net : null;
  return { seconds, proceeds, costs, net, hourly, goalSeconds };
}

const dropPercent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 6 });

export function formatDropChance(chancePerKill: number, attempts: number, atLeastOne: number) {
  if (attempts === 0 || chancePerKill === 0) return '0%';
  if (chancePerKill === 1) return '100%';
  if (atLeastOne < 1e-8) return '<0.000001%';
  if (atLeastOne > 1 - 1e-8) return '>99.999999%';
  return dropPercent.format(atLeastOne);
}

export function duration(seconds: number, language = 'en') {
  const chinese = language === 'zh-Hans';
  if (seconds < 60) return `${Number(seconds.toFixed(2))}${chinese ? ' 秒' : 's'}`;
  const total = Math.round(seconds);
  const remaining = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return [hours && `${hours.toLocaleString(chinese ? 'zh-CN' : 'en-US')}${chinese ? ' 小时' : 'h'}`,
    minutes && `${minutes}${chinese ? ' 分钟' : 'm'}`, remaining && `${remaining}${chinese ? ' 秒' : 's'}`]
    .filter(Boolean).join(' ');
}

export function idleCombatCheck(maxHp: number, thresholdPercent: number, incomingDamage: number) {
  const rawThreshold = thresholdPercent / 100 * maxHp;
  const floor = Math.floor(rawThreshold);
  // The game uses .NET Math.Round, which rounds exact midpoints to even.
  const thresholdHp = rawThreshold - floor === 0.5 ? floor + floor % 2 : Math.round(rawThreshold);
  const minimumPreHitHp = Math.min(maxHp, thresholdHp + 1);
  const maximumSurvivableDamage = minimumPreHitHp - 1;
  return { thresholdHp, minimumPreHitHp, maximumSurvivableDamage, margin: maximumSurvivableDamage - incomingDamage };
}
