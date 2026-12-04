// Clic derecho en el tablero de misiones del spawn: abre las misiones (FTB Quests).
// El tablero es el Rótulo de Supplementaries a MISIONES_RADIO bloques o menos del spawn, en el Overworld.
// Fuera del spawn, o con Shift apretado, el Rótulo funciona normal.
// Solo el servidor decide si el clic vale: antes de abrir el libro le manda al jugador la señal MISIONES_SENAL,
// y client_scripts/misiones_spawn.js deja pasar la pantalla de misiones solo después de recibirla.

const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 48
const MISIONES_SENAL = 'fdz_abrir_misiones' // igual que en client_scripts/misiones_spawn.js

BlockEvents.rightClicked(MISIONES_TABLERO, event => {
  if (String(event.hand) !== 'MAIN_HAND') return
  let player = event.player
  if (player.isShiftKeyDown()) return // con Shift el Rótulo funciona normal
  let level = event.level
  if (String(level.dimension).indexOf('overworld') < 0) return

  let spawn = level.getSharedSpawnPos()
  let dx = event.block.x + 0.5 - (spawn.getX() + 0.5)
  let dz = event.block.z + 0.5 - (spawn.getZ() + 0.5)
  if (dx * dx + dz * dz > MISIONES_RADIO * MISIONES_RADIO) return

  // La señal va por la misma conexión que el paquete que abre el libro, así que le llega antes.
  player.sendData(MISIONES_SENAL, {})
  event.server.runCommandSilent(`execute as ${player.username} run ftbquests open_book`)
  event.cancel()
})
