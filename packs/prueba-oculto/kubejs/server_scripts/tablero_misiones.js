// Clic derecho en el tablero de misiones del spawn: abre las misiones (FTB Quests).
// El tablero es el Rótulo de Supplementaries a MISIONES_RADIO bloques o menos del spawn, en el Overworld.
// Fuera del spawn, o con Shift apretado, el Rótulo funciona normal. Debe coincidir con client_scripts/misiones_spawn.js.

const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 48

BlockEvents.rightClicked(MISIONES_TABLERO, event => {
  if (String(event.hand) !== 'MAIN_HAND') return
  if (event.player.isShiftKeyDown()) return // con Shift el Rótulo funciona normal
  let level = event.level
  if (String(level.dimension).indexOf('overworld') < 0) return

  let spawn = level.getSharedSpawnPos()
  let dx = event.block.x + 0.5 - (spawn.getX() + 0.5)
  let dz = event.block.z + 0.5 - (spawn.getZ() + 0.5)
  if (dx * dx + dz * dz > MISIONES_RADIO * MISIONES_RADIO) return

  event.server.runCommandSilent(`execute as ${event.player.username} run ftbquests open_book`)
  event.cancel()
})
