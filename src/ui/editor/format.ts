import type { DeviceParams, FunctionClass } from '../../model/types';

/** Short parameter label under a symbol: C16, 40A 30mA A, T2… */
export function shortParams(fc: FunctionClass, p: DeviceParams): string {
  const s = p.rcdSelective ? ' S' : '';
  switch (fc) {
    case 'mcb':
      return `${p.curve ?? ''}${p.inA ?? '?'}`;
    case 'rcbo':
      return `${p.curve ?? ''}${p.inA ?? '?'} ${p.idnMA ?? '?'}mA`;
    case 'rcd':
      return `${p.inA ?? '?'}A ${p.idnMA ?? '?'}mA ${p.rcdType ?? ''}${s}`;
    case 'switchDisconnector':
    case 'loadSwitch':
    case 'contactor':
      return `${p.poles ?? ''} ${p.inA ?? '?'}A`;
    case 'spd':
      return p.spdType ? `T${p.spdType}` : '';
    default:
      return p.poles ?? '';
  }
}

export const num = (v: string): number | undefined => {
  if (v.trim() === '') return undefined;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};
