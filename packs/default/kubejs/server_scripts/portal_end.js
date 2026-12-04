// Portal del End: los Ojos de Ender comunes no lo abren.
// End Remastered ya lo prohíbe (USE_EYE_OF_ENDER = false), pero Pastel pone el ojo en el marco antes de que
// End Remastered lo frene. Este script cancela el clic antes de que el ítem se use, así que ninguno de los dos actúa.
// - Marco vanilla (fortalezas): nunca con Ojo de Ender común. Los ojos de End Remastered siguen funcionando.
// - Marco agrietado de Pastel (portal reubicado con el Perturbed Eye): solo si el jugador ya entró al End,
//   para que no sirva de atajo con marcos vacíos sacados de una fortaleza.

const PORTAL_OJO = 'minecraft:ender_eye'
const PORTAL_MARCO = 'minecraft:end_portal_frame'
const PORTAL_MARCO_PASTEL = 'pastel:cracked_end_portal_frame'
const PORTAL_LOGRO_END = 'minecraft:end/root' // "The End?": entrar al End

const PORTAL_AVISO = 'Este portal no acepta Ojos de Ender comunes: necesita los ojos especiales del End.'
const PORTAL_AVISO_PASTEL = 'Solo puedes usar Ojos de Ender en un portal reubicado si ya entraste al End.'

function portalYaFueAlEnd(player) {
  let logro = player.server.getAdvancements().get(PORTAL_LOGRO_END)
  if (!logro) return false
  return player.getAdvancements().getOrStartProgress(logro).isDone()
}

BlockEvents.rightClicked(event => {
  if (String(event.item.id) !== PORTAL_OJO) return
  let bloque = String(event.block.id)
  let player = event.player
  if (!player) return

  if (bloque === PORTAL_MARCO) {
    player.setStatusMessage(Text.red(PORTAL_AVISO))
    event.cancel()
  }

  if (bloque === PORTAL_MARCO_PASTEL && !portalYaFueAlEnd(player)) {
    player.setStatusMessage(Text.red(PORTAL_AVISO_PASTEL))
    event.cancel()
  }
})
