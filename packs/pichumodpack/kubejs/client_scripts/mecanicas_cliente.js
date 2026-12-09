// Misiones de mecánicas: estas pantallas solo existen en el cliente, así que el cliente avisa al servidor cuando
// el jugador abre una. El servidor (server_scripts/mecanicas.js) completa la misión que corresponde.
// - EMI: pantalla de recetas      -> 'emi'
// - Diorama: mapa del mundo        -> 'mapa'
// - Pufferfish's Skills: el árbol y Corail Tombstone: conocimiento -> 'habilidades'
// Cada aviso se manda una vez por sesión de juego.

const MECANICAS_CANAL = 'fdz_mecanica' // igual que en server_scripts/mecanicas.js

const MecScreenOpening = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Opening')

// [mecánica, clase de la pantalla]
const MECANICAS_PANTALLAS = []
;[
  ['emi', 'dev.emi.emi.screen.RecipeScreen'],
  ['mapa', 'dev.diorama.MapScreen'],
  ['habilidades', 'net.puffish.skillsmod.client.gui.SkillsScreen'],
  ['habilidades', 'ovh.corail.tombstone.gui.ScreenKnowledge']
].forEach(par => {
  try {
    MECANICAS_PANTALLAS.push([par[0], Java.loadClass(par[1])])
  } catch (e) {
    console.warn(`mecanicas_cliente: no se pudo cargar ${par[1]}: ${e}`)
  }
})

let mecanicasAvisadas = {}

NativeEvents.onEvent(MecScreenOpening, event => {
  try {
    let screen = event.getNewScreen()
    let player = Client.player
    if (!screen || !player) return
    for (let i = 0; i < MECANICAS_PANTALLAS.length; i++) {
      let cual = MECANICAS_PANTALLAS[i][0]
      if (mecanicasAvisadas[cual] || !(screen instanceof MECANICAS_PANTALLAS[i][1])) continue
      mecanicasAvisadas[cual] = true
      player.sendData(MECANICAS_CANAL, { cual: cual })
    }
  } catch (e) {
    console.warn('mecanicas_cliente: ' + e)
  }
})
