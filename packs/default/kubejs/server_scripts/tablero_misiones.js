// Clic derecho en el tablero de misiones: abre las misiones (FTB Quests).
// El tablero es el Rótulo de Supplementaries a MISIONES_RADIO bloques o menos de la casa de misiones, en el Overworld.
// La casa de misiones es el spawn del mundo, salvo que un operador la mueva con /MisionHouse (queda donde está parado;
// se guarda en los datos del servidor). Lejos de la casa, o con Shift apretado, el Rótulo funciona normal.
// El clic lo detecta el cliente (client_scripts/misiones_spawn.js) y lo avisa por MISIONES_CLIC: en un servidor, la
// protección del spawn (spawn-protection en server.properties) descarta el clic de quien no es operador antes de que
// llegue a los scripts. Aquí el servidor valida el aviso y, si vale, le manda al jugador la señal MISIONES_SENAL y
// abre el libro; el cliente deja pasar la pantalla de misiones solo después de recibir la señal.

const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 16
const MISIONES_ALCANCE = 8 // bloques: hasta dónde puede estar el jugador del tablero
const MISIONES_SENAL = 'fdz_abrir_misiones' // igual que en client_scripts/misiones_spawn.js
const MISIONES_CLIC = 'fdz_clic_tablero'    // igual que en client_scripts/misiones_spawn.js
const MISIONES_CASA = 'fdz_casa_misiones'  // igual que en client_scripts/misiones_spawn.js

// Centro de la casa de misiones: el guardado con /MisionHouse o, si no hay, el spawn del mundo.
function misionesCentro(server) {
  let datos = server.persistentData
  if (datos.contains('fdz_casa_x')) return { x: datos.getInt('fdz_casa_x'), z: datos.getInt('fdz_casa_z'), guardada: true }
  let spawn = server.overworld().getSharedSpawnPos()
  return { x: spawn.getX(), z: spawn.getZ(), guardada: false }
}

function misionesCerca(server, x, z) {
  let c = misionesCentro(server)
  let dx = x - c.x, dz = z - c.z
  return dx * dx + dz * dz <= MISIONES_RADIO * MISIONES_RADIO
}

// El cliente necesita el centro para detectar el clic. Sin casa guardada usa el spawn que ve él.
function misionesAvisarCasa(server, player) {
  let c = misionesCentro(server)
  player.sendData(MISIONES_CASA, { guardada: c.guardada, x: c.x, z: c.z })
}

PlayerEvents.loggedIn(event => misionesAvisarCasa(event.server, event.player))

ServerEvents.commandRegistry(event => {
  let Commands = event.commands
  event.register(Commands.literal('MisionHouse')
    .requires(src => src.hasPermission(2))
    .executes(ctx => {
      let player = ctx.source.getPlayerOrException()
      if (String(player.level.dimension) !== 'minecraft:overworld') {
        player.tell(Text.red('La casa de misiones tiene que estar en el Overworld.'))
        return 0
      }
      let server = ctx.source.server
      let x = Math.floor(player.x), z = Math.floor(player.z)
      server.persistentData.putInt('fdz_casa_x', x)
      server.persistentData.putInt('fdz_casa_z', z)
      server.players.forEach(p => misionesAvisarCasa(server, p))
      player.tell(Text.green(`Casa de misiones en ${x}, ${z}. Los tableros a ${MISIONES_RADIO} bloques o menos abren las misiones.`))
      return 1
    }))
})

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

  if (!misionesCerca(event.server, x, z)) return

  // La señal va por la misma conexión que el paquete que abre el libro, así que le llega antes.
  player.sendData(MISIONES_SENAL, {})
  event.server.runCommandSilent(`execute as ${player.username} run ftbquests open_book`)
})

// El cliente cancela el clic en el tablero, pero en 1.21 el paquete del clic igual llega al servidor, y aquí el
// Rótulo abriría su propia pantalla. Se cancela con las mismas condiciones que usa el cliente
// (client_scripts/misiones_spawn.js): Overworld, a MISIONES_RADIO bloques o menos de la casa de misiones, sin Shift.
// Las misiones las abre el aviso MISIONES_CLIC de arriba, no este evento.
BlockEvents.rightClicked(MISIONES_TABLERO, event => {
  let player = event.player
  if (!player || player.isShiftKeyDown()) return
  let level = event.level
  if (String(level.dimension) !== 'minecraft:overworld') return
  if (!misionesCerca(event.server, event.block.x, event.block.z)) return
  event.cancel()
})
