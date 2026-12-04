// Las misiones (FTB Quests) solo se abren haciendo clic derecho en el tablero del spawn.
// La tecla, el libro y el botón del inventario quedan bloqueados. En creativo/espectador no se bloquea (para editar).
// Quien decide si el clic en el tablero vale es el servidor (server_scripts/tablero_misiones.js): cuando vale, manda
// la señal MISIONES_SENAL justo antes de abrir el libro. Este script no revisa ni el bloque ni la distancia al spawn,
// así que no depende de la latencia ni de que el cliente vea el spawn igual que el servidor.

const MISIONES_SENAL = 'fdz_abrir_misiones' // igual que en server_scripts/tablero_misiones.js
const MISIONES_ESPERA_MS = 15000 // margen para que llegue el libro después de la señal, aunque el servidor vaya lento

const ScreenOpening = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Opening')

let misionesPermitidasHasta = 0 // ventana abierta por la señal del servidor
let sesionDeMisiones = false    // true mientras el jugador sigue dentro de menús abiertos desde el tablero

let ClaseQuestScreen = null
let ClaseScreenWrapper = null
try {
  ClaseQuestScreen = Java.loadClass('dev.ftb.mods.ftbquests.client.gui.quests.QuestScreen')
  ClaseScreenWrapper = Java.loadClass('dev.ftb.mods.ftblibrary.ui.ScreenWrapper')
} catch (e) {
  console.warn('misiones_spawn: no se pudieron cargar las clases de FTB Quests: ' + e)
}

// Solo la pantalla principal de misiones (QuestScreen dentro de un ScreenWrapper de FTB Library).
function esPantallaDeMisiones(screen) {
  if (!screen || !ClaseQuestScreen || !ClaseScreenWrapper) return false
  if (!(screen instanceof ClaseScreenWrapper)) return false
  let gui = screen.getGui()
  return gui != null && gui instanceof ClaseQuestScreen
}

// El servidor aprobó un clic en el tablero: la próxima pantalla de misiones puede abrirse.
NetworkEvents.dataReceived(MISIONES_SENAL, event => {
  misionesPermitidasHasta = Date.now() + MISIONES_ESPERA_MS
})

// Al volver al juego (sin ninguna pantalla abierta) termina la sesión: para volver a ver las misiones hay que ir al tablero.
ClientEvents.tick(event => {
  if (sesionDeMisiones && !Client.screen) sesionDeMisiones = false
})

// Clic derecho en el tablero del spawn: se cancela aquí y se le avisa al servidor por MISIONES_CLIC.
// En un servidor, la protección del spawn descarta el clic normal de quien no es operador antes de que llegue a los
// scripts; este aviso no pasa por ahí. El servidor valida todo de nuevo (server_scripts/tablero_misiones.js).
// Con Shift, fuera del Overworld o lejos de la casa de misiones (el spawn, o la que puso /MisionHouse), el Rótulo funciona normal.
const MISIONES_CLIC = 'fdz_clic_tablero' // igual que en server_scripts/tablero_misiones.js
const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 16 // igual que en server_scripts/tablero_misiones.js
const MISIONES_CASA = 'fdz_casa_misiones' // igual que en server_scripts/tablero_misiones.js

// Casa de misiones que manda el servidor al entrar y cuando un operador usa /MisionHouse. Sin casa guardada, el spawn.
let misionesCasa = null
NetworkEvents.dataReceived(MISIONES_CASA, event => {
  misionesCasa = event.data.getBoolean('guardada') ? { x: event.data.getInt('x'), z: event.data.getInt('z') } : null
})

const RightClickBlock = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock')
const InteractionResult = Java.loadClass('net.minecraft.world.InteractionResult')

NativeEvents.onEvent(RightClickBlock, event => {
  try {
    let level = event.getLevel()
    if (!level.isClientSide()) return // en un solo jugador el evento también corre en el servidor integrado
    if (String(event.getHand()) !== 'MAIN_HAND') return
    let player = Client.player
    if (!player || player.isShiftKeyDown()) return
    if (String(level.dimension) !== 'minecraft:overworld') return
    let pos = event.getPos()
    if (String(level.getBlock(pos).id) !== MISIONES_TABLERO) return
    let cx, cz
    if (misionesCasa) { cx = misionesCasa.x; cz = misionesCasa.z }
    else { let spawn = level.getSharedSpawnPos(); cx = spawn.getX(); cz = spawn.getZ() }
    let dx = pos.getX() - cx
    let dz = pos.getZ() - cz
    if (dx * dx + dz * dz > MISIONES_RADIO * MISIONES_RADIO) return

    player.sendData(MISIONES_CLIC, { x: pos.getX(), y: pos.getY(), z: pos.getZ() })
    console.info('misiones_spawn: clic en el tablero, aviso al servidor')
    event.setCancellationResult(InteractionResult.SUCCESS) // mueve el brazo, como un clic normal
    event.setCanceled(true)                                  // no abre el Rótulo ni manda el clic al servidor
  } catch (e) { console.warn('misiones_spawn (tablero): ' + e) }
})

NativeEvents.onEvent(ScreenOpening, event => {
  try {
    let screen = event.getNewScreen()
    if (!esPantallaDeMisiones(screen)) return

    let player = Client.player
    if (!player) return
    if (player.isCreative() || player.isSpectator()) return
    // Abierta desde el tablero, o volviendo a las misiones desde un menú abierto desde ellas (recetas, recompensas...).
    if (Date.now() <= misionesPermitidasHasta || (sesionDeMisiones && Client.screen)) {
      misionesPermitidasHasta = 0 // cada señal abre una sola vez
      sesionDeMisiones = true
      return
    }

    event.setCanceled(true)
    player.displayClientMessage(Text.gold('Las misiones se ven en el tablero de misiones.'), true)
  } catch (e) { console.warn('misiones_spawn (pantalla): ' + e) }
})
