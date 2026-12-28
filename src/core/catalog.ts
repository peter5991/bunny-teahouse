import stages from '../data/stages.json'
import props from '../data/props.json'
import bunnies from '../data/bunnies.json'
import combos from '../data/combos.json'
import gifts from '../data/souvenirs.json'
import rules from '../data/match3.json'

export { stages, props, bunnies, combos, gifts, rules }
export type Combo = (typeof combos)[number]
export type Prop = (typeof props)[number]
export type Bunny = (typeof bunnies)[number]
export type Stage = (typeof stages)[number]
function byId<T extends {id:string}>(rows: T[]): Record<string,T> {
  return Object.fromEntries(rows.map(row => [row.id, row]))
}
export const prop = byId(props)
export const bunny = byId(bunnies)
export const combo = byId(combos)
export const gift = byId(gifts)
export const clamp = (x:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, x))

