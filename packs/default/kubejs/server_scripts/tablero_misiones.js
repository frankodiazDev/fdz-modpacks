// Clic derecho en el tablero de misiones del spawn: abre las misiones (FTB Quests).
// El tablero es el Rótulo de Supplementaries a MISIONES_RADIO bloques o menos del spawn, en el Overworld.
// Fuera del spawn, o con Shift apretado, el Rótulo funciona normal.
// El clic lo detecta el cliente (client_scripts/misiones_spawn.js) y lo avisa por MISIONES_CLIC: en un servidor, la
// protección del spawn (spawn-protection en server.properties) descarta el clic de quien no es operador antes de que
// llegue a los scripts. Aquí el servidor valida el aviso y, si vale, le manda al jugador la señal MISIONES_SENAL y
// abre el libro; el cliente deja pasar la pantalla de misiones solo después de recibir la señal.

const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 48
const MISIONES_ALCANCE = 8 // bloques: hasta dónde puede estar el jugador del tablero
const MISIONES_SENAL = 'fdz_abrir_misiones' // igual que en client_scripts/misiones_spawn.js
const MISIONES_CLIC = 'fdz_clic_tablero'    // igual que en client_scripts/misiones_spawn.js

NetworkEvents.dataReceived(MISIONES_CLIC, event => {
  let player = event.player
  if (!player) return
  let level = player.serverLevel()
  if (String(level.dimension) !== 'minecraft:overworld') return

  let x = event.data.getInt('x')
  let y = event.data.getInt('y')
  let z = event.data.getInt('z')
  if (String(level.getBlock(x, y, z).id) !== MISIONES_TABLERO) return

  // El jugador tiene que estar al alcance del tablero
  let px = player.x - (x + 0.5), py = player.y - (y + 0.5), pz = player.z - (z + 0.5)
  if (px * px + py * py + pz * pz > MISIONES_ALCANCE * MISIONES_ALCANCE) return

  let spawn = level.getSharedSpawnPos()
  let dx = x + 0.5 - (spawn.getX() + 0.5)
  let dz = z + 0.5 - (spawn.getZ() + 0.5)
  if (dx * dx + dz * dz > MISIONES_RADIO * MISIONES_RADIO) return

  // La señal va por la misma conexión que el paquete que abre el libro, así que le llega antes.
  player.sendData(MISIONES_SENAL, {})
  event.server.runCommandSilent(`execute as ${player.username} run ftbquests open_book`)
})

// El cliente cancela el clic en el tablero, pero en 1.21 el paquete del clic igual llega al servidor, y aquí el
// Rótulo abriría su propia pantalla. Se cancela con las mismas condiciones que usa el cliente
// (client_scripts/misiones_spawn.js): Overworld, a MISIONES_RADIO bloques o menos del spawn, sin Shift.
// Las misiones las abre el aviso MISIONES_CLIC de arriba, no este evento.
BlockEvents.rightClicked(MISIONES_TABLERO, event => {
  let player = event.player
  if (!player || player.isShiftKeyDown()) return
  let level = event.level
  if (String(level.dimension) !== 'minecraft:overworld') return
  let spawn = level.getSharedSpawnPos()
  let dx = event.block.x - spawn.getX()
  let dz = event.block.z - spawn.getZ()
  if (dx * dx + dz * dz > MISIONES_RADIO * MISIONES_RADIO) return
  event.cancel()
})
