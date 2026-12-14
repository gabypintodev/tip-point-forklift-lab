import type { Level } from '../sim/levels.ts'

/** Where the player is in the build, pack, test cycle. */
export function steps(level: Level, current: number): string {
  const names = level.preset ? ['Build', 'Test'] : ['Build', 'Pack', 'Test']
  return `<ol class="steps">${names.map((name, i) => `<li ${i === current ? 'aria-current="step"' : ''}><i>${i + 1}</i>${name}</li>`).join('')}</ol>`
}
