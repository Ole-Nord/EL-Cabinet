import type { Curve, FunctionClass, Poles, RcdType } from '../model/types';
import type { CatalogItem, Series } from './types';

// Starter catalog (B4): typical Schneider modular devices. Every value is from
// memory, NOT checked against se.com: verified=false, article='' (A1: articles
// are never invented). The user checks and fills them in the app or by CSV.
// UNVERIFIED: all parameters below (Icn per series, widths in modules, ranges).

const base = { article: '', datasheetUrl: '', verified: false, source: 'memory' } as const;

const ICN: Record<Series, number> = { Resi9: 6, Easy9: 4.5, Acti9: 6 };

function mcb(series: Series, poles: Poles, curve: Curve, inA: number): CatalogItem {
  const modules = poles === '3P' ? 3 : poles === '1P+N' ? 2 : 1;
  const p = poles.toLowerCase().replace('+', '');
  return {
    ...base,
    id: `${series.toLowerCase()}-mcb-${p}-${curve.toLowerCase()}${inA}`,
    series,
    functionClass: 'mcb',
    params: { poles, curve, inA, icnKA: ICN[series], modules },
    names: {
      ru: `Автомат ${series} ${poles} ${curve}${inA}`,
      en: `Circuit breaker ${series} ${poles} ${curve}${inA}`,
      lv: `Automātslēdzis ${series} ${poles} ${curve}${inA}`,
    },
  };
}

function rcd(series: Series, poles: Poles, inA: number, idnMA: number, rcdType: RcdType, selective = false): CatalogItem {
  const modules = poles === '4P' ? 4 : 2;
  const s = selective ? ' S' : '';
  return {
    ...base,
    id: `${series.toLowerCase()}-rcd-${poles.toLowerCase()}-${inA}a-${idnMA}ma-${rcdType.toLowerCase()}${selective ? '-s' : ''}`,
    series,
    functionClass: 'rcd',
    params: { poles, inA, idnMA, rcdType, rcdSelective: selective, modules },
    names: {
      ru: `УЗО ${series} ${poles} ${inA} А ${idnMA} мА тип ${rcdType}${s}`,
      en: `RCCB ${series} ${poles} ${inA} A ${idnMA} mA type ${rcdType}${s}`,
      lv: `Noplūdes strāvas slēdzis ${series} ${poles} ${inA} A ${idnMA} mA tips ${rcdType}${s}`,
    },
  };
}

function rcbo(series: Series, curve: Curve, inA: number, idnMA: number, rcdType: RcdType): CatalogItem {
  return {
    ...base,
    id: `${series.toLowerCase()}-rcbo-1pn-${curve.toLowerCase()}${inA}-${idnMA}ma-${rcdType.toLowerCase()}`,
    series,
    functionClass: 'rcbo',
    params: { poles: '1P+N', curve, inA, icnKA: ICN[series], idnMA, rcdType, modules: 2 },
    names: {
      ru: `Дифавтомат ${series} 1P+N ${curve}${inA} ${idnMA} мА тип ${rcdType}`,
      en: `RCBO ${series} 1P+N ${curve}${inA} ${idnMA} mA type ${rcdType}`,
      lv: `Difautomāts ${series} 1P+N ${curve}${inA} ${idnMA} mA tips ${rcdType}`,
    },
  };
}

function simple(
  series: Series,
  functionClass: FunctionClass,
  key: string,
  params: CatalogItem['params'],
  names: CatalogItem['names'],
): CatalogItem {
  return { ...base, id: `${series.toLowerCase()}-${key}`, series, functionClass, params, names };
}

function enclosure(series: Series, rows: number, modulesPerRow: number): CatalogItem {
  return {
    ...base,
    id: `${series.toLowerCase()}-enclosure-${rows}x${modulesPerRow}`,
    series,
    functionClass: 'enclosure',
    params: {},
    enclosure: { rows, modulesPerRow },
    names: {
      ru: `Корпус ${series} ${rows}×${modulesPerRow} мод.`,
      en: `Enclosure ${series} ${rows}×${modulesPerRow} modules`,
      lv: `Korpuss ${series} ${rows}×${modulesPerRow} mod.`,
    },
  };
}

/** Modular contactors with 230 V AC coil. UNVERIFIED: ratings and widths. */
function contactors(): CatalogItem[] {
  const list: [Series, Poles, number, number][] = [
    ['Acti9', '2P', 16, 1], ['Acti9', '2P', 20, 1], ['Acti9', '2P', 25, 1], ['Acti9', '2P', 40, 2], ['Acti9', '2P', 63, 3],
    ['Acti9', '4P', 25, 2], ['Acti9', '4P', 40, 3], ['Acti9', '4P', 63, 3],
    ['Resi9', '2P', 25, 1], ['Resi9', '4P', 25, 2],
  ];
  return list.map(([series, poles, inA, modules]) =>
    simple(series, 'contactor', `contactor-${poles.toLowerCase()}-${inA}a-230v`, { poles, inA, modules }, {
      ru: `Контактор модульный ${series} ${poles} ${inA} А, катушка 230 В`,
      en: `Modular contactor ${series} ${poles} ${inA} A, 230 V coil`,
      lv: `Modulārais kontaktors ${series} ${poles} ${inA} A, spole 230 V`,
    }),
  );
}

export const BASE_CATALOG: CatalogItem[] = [
  // Breakers
  // Oleg's priority (2026-12-13): 1- and 3-phase breakers up to 63 A, RCDs, 230 V contactors.
  ...[6, 10, 16, 20, 25, 32, 40, 50, 63].map((a) => mcb('Easy9', '1P', 'C', a)),
  ...[6, 10, 16, 20].map((a) => mcb('Easy9', '1P', 'B', a)),
  ...[10, 16, 20, 25, 32, 40, 50, 63].map((a) => mcb('Easy9', '3P', 'C', a)),
  ...[6, 10, 16, 20, 25, 32, 40].map((a) => mcb('Resi9', '1P', 'C', a)),
  ...[10, 16, 20].map((a) => mcb('Resi9', '1P', 'B', a)),
  ...[16, 20, 25, 32, 40, 63].map((a) => mcb('Resi9', '3P', 'C', a)),
  ...[6, 10, 16, 20, 25, 32, 40, 50, 63].map((a) => mcb('Acti9', '1P', 'C', a)),
  ...[10, 16, 20, 25, 32, 40, 50, 63].map((a) => mcb('Acti9', '3P', 'C', a)),
  // RCDs
  rcd('Easy9', '2P', 25, 30, 'AC'),
  rcd('Easy9', '2P', 40, 30, 'AC'),
  rcd('Easy9', '2P', 63, 30, 'AC'),
  rcd('Easy9', '4P', 40, 30, 'AC'),
  rcd('Easy9', '4P', 63, 30, 'AC'),
  rcd('Resi9', '2P', 25, 30, 'A'),
  rcd('Resi9', '2P', 40, 30, 'A'),
  rcd('Resi9', '2P', 63, 30, 'A'),
  rcd('Resi9', '4P', 40, 30, 'A'),
  rcd('Resi9', '4P', 63, 30, 'A'),
  rcd('Resi9', '4P', 63, 300, 'A', true),
  rcd('Resi9', '2P', 25, 10, 'A'),
  rcd('Acti9', '2P', 25, 30, 'A'),
  rcd('Acti9', '2P', 40, 30, 'A'),
  rcd('Acti9', '2P', 63, 30, 'A'),
  rcd('Acti9', '4P', 40, 30, 'A'),
  rcd('Acti9', '4P', 63, 30, 'A'),
  rcd('Acti9', '4P', 63, 300, 'A', true),
  rcd('Acti9', '2P', 63, 100, 'A', true),
  // RCBOs
  rcbo('Easy9', 'C', 10, 30, 'AC'),
  rcbo('Easy9', 'C', 16, 30, 'AC'),
  rcbo('Easy9', 'C', 20, 30, 'AC'),
  rcbo('Acti9', 'C', 16, 30, 'A'),
  // Main switches
  simple('Easy9', 'switchDisconnector', 'switch-2p-63a', { poles: '2P', inA: 63, modules: 2 }, {
    ru: 'Выключатель-разъединитель Easy9 2P 63 А', en: 'Switch-disconnector Easy9 2P 63 A', lv: 'Slodzes atdalītājs Easy9 2P 63 A',
  }),
  simple('Easy9', 'switchDisconnector', 'switch-4p-63a', { poles: '4P', inA: 63, modules: 4 }, {
    ru: 'Выключатель-разъединитель Easy9 4P 63 А', en: 'Switch-disconnector Easy9 4P 63 A', lv: 'Slodzes atdalītājs Easy9 4P 63 A',
  }),
  simple('Acti9', 'switchDisconnector', 'switch-2p-40a', { poles: '2P', inA: 40, modules: 2 }, {
    ru: 'Выключатель-разъединитель Acti9 2P 40 А', en: 'Switch-disconnector Acti9 2P 40 A', lv: 'Slodzes atdalītājs Acti9 2P 40 A',
  }),
  simple('Acti9', 'switchDisconnector', 'switch-4p-100a', { poles: '4P', inA: 100, modules: 4 }, {
    ru: 'Выключатель-разъединитель Acti9 4P 100 А', en: 'Switch-disconnector Acti9 4P 100 A', lv: 'Slodzes atdalītājs Acti9 4P 100 A',
  }),
  // SPDs
  simple('Easy9', 'spd', 'spd-t2-1pn', { poles: '1P+N', spdType: '2', modules: 2 }, {
    ru: 'УЗИП Easy9 тип 2 1P+N', en: 'SPD Easy9 type 2 1P+N', lv: 'Pārsprieguma aizsardzība Easy9 2. tips 1P+N',
  }),
  simple('Easy9', 'spd', 'spd-t2-3pn', { poles: '3P+N', spdType: '2', modules: 4 }, {
    ru: 'УЗИП Easy9 тип 2 3P+N', en: 'SPD Easy9 type 2 3P+N', lv: 'Pārsprieguma aizsardzība Easy9 2. tips 3P+N',
  }),
  simple('Acti9', 'spd', 'spd-t12-3pn', { poles: '3P+N', spdType: '1+2', modules: 4 }, {
    ru: 'УЗИП Acti9 тип 1+2 3P+N', en: 'SPD Acti9 type 1+2 3P+N', lv: 'Pārsprieguma aizsardzība Acti9 1.+2. tips 3P+N',
  }),
  // Control and metering
  simple('Acti9', 'voltageRelay', 'voltage-relay-1p', { poles: '1P+N', modules: 2 }, {
    ru: 'Реле напряжения Acti9 1P+N', en: 'Voltage relay Acti9 1P+N', lv: 'Sprieguma relejs Acti9 1P+N',
  }),
  ...contactors(),
  simple('Acti9', 'impulseRelay', 'impulse-relay-1p-16a', { poles: '1P', inA: 16, modules: 1 }, {
    ru: 'Импульсное реле Acti9 1P 16 А', en: 'Impulse relay Acti9 1P 16 A', lv: 'Impulsa relejs Acti9 1P 16 A',
  }),
  simple('Acti9', 'timer', 'timer-staircase', { modules: 1 }, {
    ru: 'Таймер лестничный Acti9', en: 'Staircase timer Acti9', lv: 'Kāpņu taimeris Acti9',
  }),
  simple('Acti9', 'meter', 'meter-1ph', { poles: '1P+N', modules: 1 }, {
    ru: 'Счётчик электроэнергии Acti9 1ф', en: 'Energy meter Acti9 1-phase', lv: 'Elektroenerģijas skaitītājs Acti9 1f',
  }),
  simple('Acti9', 'meter', 'meter-3ph', { poles: '3P+N', modules: 5 }, {
    ru: 'Счётчик электроэнергии Acti9 3ф', en: 'Energy meter Acti9 3-phase', lv: 'Elektroenerģijas skaitītājs Acti9 3f',
  }),
  // Accessories (not counted in rail fill: modules = 0)
  simple('Easy9', 'busbar', 'busbar-1pn-12', { poles: '1P+N', modules: 0 }, {
    ru: 'Гребёнчатая шина Easy9 1P+N 12 мод.', en: 'Comb busbar Easy9 1P+N 12 modules', lv: 'Ķemmes kopne Easy9 1P+N 12 mod.',
  }),
  simple('Easy9', 'busbar', 'busbar-3p-12', { poles: '3P', modules: 0 }, {
    ru: 'Гребёнчатая шина Easy9 3P 12 мод.', en: 'Comb busbar Easy9 3P 12 modules', lv: 'Ķemmes kopne Easy9 3P 12 mod.',
  }),
  simple('Easy9', 'terminal', 'terminal-n', { modules: 0 }, {
    ru: 'Клеммная шина N Easy9', en: 'Neutral terminal bar Easy9', lv: 'N spaiļu josla Easy9',
  }),
  simple('Easy9', 'terminal', 'terminal-pe', { modules: 0 }, {
    ru: 'Клеммная шина PE Easy9', en: 'Earth terminal bar Easy9', lv: 'PE spaiļu josla Easy9',
  }),
  // Enclosures
  enclosure('Easy9', 1, 12),
  enclosure('Easy9', 2, 12),
  enclosure('Easy9', 3, 12),
  enclosure('Easy9', 4, 12),
  enclosure('Resi9', 1, 13),
  enclosure('Resi9', 2, 13),
  enclosure('Resi9', 3, 13),
  enclosure('Resi9', 4, 13),
];
