// Las misiones (FTB Quests) solo se abren haciendo clic derecho en el tablero del spawn.
// La tecla, el libro y el botón del inventario quedan bloqueados. En creativo/espectador no se bloquea (para editar).
// El tablero es el Rótulo de Supplementaries (supplementaries:notice_board) a MISIONES_RADIO bloques o menos del spawn.
// La parte de servidor está en server_scripts/tablero_misiones.js (deben coincidir bloque y radio).

const MISIONES_TABLERO = 'supplementaries:notice_board'
const MISIONES_RADIO = 48

const ScreenOpening = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Opening')
const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const RightClickBlock = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock')

let misionesPermitidasHasta = 0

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

function cercaDelSpawn(level, x, z) {
  if (String(level.dimension()).indexOf('minecraft:overworld') < 0) return false
  let spawn = level.getSharedSpawnPos()
  let dx = x - (spawn.getX() + 0.5)
  let dz = z - (spawn.getZ() + 0.5)
  return dx * dx + dz * dz <= MISIONES_RADIO * MISIONES_RADIO
}

// Clic en el tablero (lado cliente): habilita la apertura durante 3 segundos.
NativeEvents.onEvent(RightClickBlock, event => {
  try {
  let level = event.getLevel()
  if (!level.isClientSide()) return
  if (event.getEntity().isShiftKeyDown()) return // con Shift el Rótulo funciona normal
  let pos = event.getPos()
  let id = String(BuiltInRegistries.BLOCK.getKey(level.getBlockState(pos).getBlock()))
  if (id !== MISIONES_TABLERO) return
  if (!cercaDelSpawn(level, pos.getX() + 0.5, pos.getZ() + 0.5)) return
  misionesPermitidasHasta = Date.now() + 3000
  } catch (e) { console.warn('misiones_spawn (clic): ' + e) }
})

NativeEvents.onEvent(ScreenOpening, event => {
  try {
  let screen = event.getNewScreen()
  if (!esPantallaDeMisiones(screen)) return

  let player = Client.player
  if (!player) return
  if (player.isCreative() || player.isSpectator()) return
  if (Date.now() <= misionesPermitidasHasta) return
  // Si ya hay una pantalla de misiones abierta (navegar entre capítulos o recompensas), no bloquear.
  if (esPantallaDeMisiones(Client.screen)) return

  event.setCanceled(true)
  player.displayClientMessage(Text.gold('Las misiones se ven en el tablero del spawn.'), true)
  } catch (e) { console.warn('misiones_spawn (pantalla): ' + e) }
})
