// Refuerzo parcial: daño atribuible y registro inicial de encuentros.
const REFUERZO_MULTIPLICADOR_DANO = 1.6
const REFUERZO_RADIO_MUERTE = 64
const REFUERZO_VIDA_POR_MUERTE = 0.25
const REFUERZO_MAX_MUERTES_VIDA = 4
const REFUERZO_EPSILON_VIDA = 0.0001
const REFUERZO_CURACION_MUERTE = 0.35
const REFUERZO_INTERVALO_REGENERACION = 20
const REFUERZO_TASAS_REGENERACION = [1, 2, 3, 4, 9, 14, 19, 20]
const REFUERZO_JEFES = {
  'minecraft:elder_guardian': true,
  'mowziesmobs:ferrous_wroughtnaut': true,
  'mowziesmobs:umvuthi': true,
  'mowziesmobs:sculptor': true,
  'mowziesmobs:frostmaw': true,
  'block_factorys_bosses:sandworm': true,
  'block_factorys_bosses:yeti': true,
  'block_factorys_bosses:infernal_dragon': true,
  'block_factorys_bosses:kraken': true,
  'block_factorys_bosses:underworld_knight': true,
  'block_factorys_bosses:pirate_captain': true,
  'minecraft:wither': true,
  'minecraft:warden': true,
  'minecraft:ender_dragon': true,
  'irons_spellbooks:dead_king': true,
  'irons_spellbooks:fire_boss': true,
  'irons_spellbooks:archevoker': true,
  'irons_spellbooks:citadel_keeper': true,
  'cataclysm:maledictus': true,
  'cataclysm:ancient_remnant': true,
  'cataclysm:the_harbinger': true,
  'cataclysm:the_leviathan': true,
  'cataclysm:scylla': true,
  'cataclysm:ignis': true,
  'cataclysm:netherite_monstrosity': true,
  'cataclysm:ender_guardian': true,
  'cataclysm:ignited_revenant': true,
  'cataclysm:wadjet': true,
  'cataclysm:ender_golem': true,
  'cataclysm:coralssus': true,
  'cataclysm:the_prowler': true,
  'cataclysm:aptrgangr': true,
  'cataclysm:kobolediator': true,
  'cataclysm:amethyst_crab': true,
  'cataclysm:clawdian': true,
  'galosphere:berserker': true
}

// No se atribuyen fuentes anónimas por cercanía. Entre las excepciones están
// SolarBeam/fuego y congelación de Mowzie, congelación del Yeti, magia anónima
// del Infernal Dragon, Leviathan e Ignis, rayos de la dragona y su antivuelo.
const REFUERZO_EVENTO_DANO = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre')
const REFUERZO_PRIORIDAD = Java.loadClass('net.neoforged.bus.api.EventPriority')
let refuerzoAvisoDano = false
NativeEvents.onEvent(REFUERZO_PRIORIDAD.LOWEST, REFUERZO_EVENTO_DANO, evento => {
  try {
    const victima = evento.getEntity()
    if (REFUERZO_JEFES[String(victima.type)] === true) return
    const contenedor = evento.getContainer()
    const causante = contenedor.getSource().getEntity()
    if (!causante || REFUERZO_JEFES[String(causante.type)] !== true) return
    const dano = contenedor.getNewDamage()
    if (dano > 0) contenedor.setNewDamage(dano * REFUERZO_MULTIPLICADOR_DANO)
  } catch (error) {
    if (!refuerzoAvisoDano) {
      refuerzoAvisoDano = true
      console.warn(`[BossTest] No se pudo aplicar el refuerzo de daño: ${error}`)
    }
  }
})

// Datos propios persistentes; los demás scripts conservan sus propias claves.
const REFUERZO_DATOS = 'pichucraft_refuerzo'
const REFUERZO_PARTICIPANTES = 'participantes'
const REFUERZO_RETRASO_BASE = 1
let refuerzoAvisoParticipacion = false
let refuerzoAvisoBase = false
let refuerzoAvisoIndice = false
let refuerzoAvisoMuerte = false
let refuerzoIndiceInicializado = false
const REFUERZO_INDICE = new Set()
const REFUERZO_COLA_APARICIONES = new Set()
const REFUERZO_ESTADO_VIDA = new Map()
const REFUERZO_AVISOS_VIDA = new Set()
const REFUERZO_AVISOS_PUERTA = new Set()
const REFUERZO_ULTIMO_PULSO = new Map()
let refuerzoTick = 0

// Una lectura correcta puede devolver null; una API ausente no equivale a null.
function refuerzoLeer(objeto, nombre) {
  try {
    if (objeto === null || objeto === undefined) return { ok: false }
    const miembro = objeto[nombre]
    if (miembro === undefined) return { ok: false }
    return { ok: true, value: typeof miembro === 'function' ? miembro.call(objeto) : miembro }
  } catch (error) {
    return { ok: false }
  }
}

function refuerzoAvisarPuerta(tipo, motivo) {
  if (REFUERZO_AVISOS_PUERTA.has(tipo)) return
  REFUERZO_AVISOS_PUERTA.add(tipo)
  console.warn(`[BossTest] Puerta de curación cerrada para ${tipo}: ${motivo}`)
}

// Solo se abren las puertas cuyas condiciones se pueden comprobar.
function refuerzoPuertaSegura(jefe) {
  const tipo = String(jefe.type)
  if (tipo === 'minecraft:ender_dragon') return false
  const genericos = {
    'minecraft:elder_guardian': true,
    'block_factorys_bosses:pirate_captain': true,
    'irons_spellbooks:archevoker': true,
    'cataclysm:coralssus': true,
    'cataclysm:clawdian': true
  }
  if (genericos[tipo] !== true && tipo !== 'minecraft:wither' &&
      tipo !== 'cataclysm:the_prowler' && tipo !== 'cataclysm:aptrgangr') {
    refuerzoAvisarPuerta(tipo, 'condiciones específicas aún no verificadas')
    return false
  }
  const vivo = refuerzoLeer(jefe, 'isAlive')
  const retirado = refuerzoLeer(jefe, 'isRemoved')
  const muriendo = refuerzoLeer(jefe, 'isDeadOrDying')
  if (!vivo.ok || !retirado.ok || !muriendo.ok ||
      typeof vivo.value !== 'boolean' || typeof retirado.value !== 'boolean' ||
      typeof muriendo.value !== 'boolean') {
    refuerzoAvisarPuerta(tipo, 'no se pudo comprobar el estado vital')
    return false
  }
  if (!vivo.value || retirado.value || muriendo.value) return false
  if (tipo === 'minecraft:wither') {
    const invulnerable = refuerzoLeer(jefe, 'getInvulnerableTicks')
    if (!invulnerable.ok || typeof invulnerable.value !== 'number' ||
        !isFinite(invulnerable.value)) {
      refuerzoAvisarPuerta(tipo, 'no se pudo comprobar getInvulnerableTicks')
      return false
    }
    return invulnerable.value === 0
  }
  if (tipo === 'cataclysm:the_prowler' || tipo === 'cataclysm:aptrgangr') {
    const ataque = refuerzoLeer(jefe, 'getAttackState')
    if (!ataque.ok || typeof ataque.value !== 'number' || !isFinite(ataque.value)) {
      refuerzoAvisarPuerta(tipo, 'no se pudo comprobar getAttackState')
      return false
    }
    return ataque.value === 0
  }
  return true
}

function refuerzoCurar(jefe, cantidad) {
  const tipo = String(jefe.type)
  try {
    if (!refuerzoPuertaSegura(jefe)) return
    const vida = Number(jefe.getHealth())
    const maxima = Number(jefe.getMaxHealth())
    if (!isFinite(vida) || !isFinite(maxima) || !isFinite(cantidad) ||
        vida <= 0 || maxima <= 0 || cantidad <= 0) return
    const curacion = Math.min(cantidad, maxima - vida)
    if (curacion > 0) jefe.heal(curacion)
  } catch (error) {
    refuerzoAvisarPuerta(tipo, `no se pudo comprobar o aplicar la curación: ${error}`)
  }
}

// La API de modificadores transitorios se comprueba antes de cambiar el atributo.
function refuerzoAjustarVida(jefe) {
  if (String(jefe.type) === 'minecraft:ender_dragon') return
  const datos = jefe.persistentData.getCompound(REFUERZO_DATOS)
  if (!datos.getBoolean('activo') || !datos.getBoolean('base_capturada')) return

  let atributo = null
  let id = null
  let anterior = null
  let modificado = false
  let objetivo = NaN
  let baseAtributo = NaN
  try {
    const base = Number(datos.getDouble('base'))
    const muertes = datos.getInt('muertes')
    objetivo = base * (1 + REFUERZO_VIDA_POR_MUERTE * Math.min(muertes, REFUERZO_MAX_MUERTES_VIDA))
    if (!isFinite(base) || base <= 0 || muertes < 0 || !isFinite(objetivo) || objetivo <= 0) {
      throw new Error('base, muertes u objetivo de vida no válidos')
    }
    const atributos = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
    const ubicacion = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const modificador = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
    const operacion = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
    id = ubicacion.fromNamespaceAndPath('pichucraft', 'boss_health_boost')
    atributo = jefe.getAttribute(atributos.MAX_HEALTH)
    if (!atributo || typeof atributo.getModifier !== 'function' ||
        typeof atributo.removeModifier !== 'function' ||
        typeof atributo.addTransientModifier !== 'function' ||
        typeof atributo.getValue !== 'function' || typeof atributo.getBaseValue !== 'function') {
      throw new Error('API de modificador transitorio MAX_HEALTH no disponible')
    }
    const actual = Number(atributo.getValue())
    baseAtributo = Number(atributo.getBaseValue())
    if (!isFinite(actual) || !isFinite(baseAtributo)) throw new Error('atributo de vida no finito')
    const estado = REFUERZO_ESTADO_VIDA.get(jefe)
    if (estado && estado.objetivo === objetivo && estado.base === baseAtributo && estado.actual === actual) return

    anterior = atributo.getModifier(id)
    modificado = true
    if (anterior) atributo.removeModifier(id)
    const m0 = Number(atributo.getValue())
    atributo.addTransientModifier(new modificador(id, 1, operacion.ADD_VALUE))
    const m1 = Number(atributo.getValue())
    atributo.removeModifier(id)
    const pendiente = m1 - m0
    const cantidad = (objetivo - m0) / pendiente
    if (!isFinite(m0) || !isFinite(m1) || !isFinite(pendiente) || pendiente <= 0 || !isFinite(cantidad)) {
      throw new Error('calibración de vida no finita o sin pendiente positiva')
    }
    atributo.addTransientModifier(new modificador(id, cantidad, operacion.ADD_VALUE))
    const final = Number(atributo.getValue())
    const tolerancia = REFUERZO_EPSILON_VIDA * Math.max(1, Math.abs(objetivo))
    if (!isFinite(final) || Math.abs(final - objetivo) > tolerancia) {
      throw new Error('la vida máxima efectiva no coincide con el objetivo')
    }
    modificado = false
    REFUERZO_ESTADO_VIDA.set(jefe, { objetivo: objetivo, base: baseAtributo, actual: final })
    if (Number(jefe.getHealth()) > objetivo) jefe.setHealth(objetivo)
  } catch (error) {
    if (modificado && atributo && id) {
      try {
        atributo.removeModifier(id)
        if (anterior) atributo.addTransientModifier(anterior)
      } catch (restauracion) {
        error = `${error}; no se pudo restaurar el modificador propio: ${restauracion}`
      }
    }
    // No se vuelve a tocar el atributo hasta que cambie el objetivo o el valor observado.
    try {
      if (atributo && isFinite(objetivo) && isFinite(baseAtributo)) {
        const actual = Number(atributo.getValue())
        if (isFinite(actual)) REFUERZO_ESTADO_VIDA.set(jefe, { objetivo: objetivo, base: baseAtributo, actual: actual })
      }
    } catch (ignorado) {}
    const clave = String(jefe.uuid)
    if (!REFUERZO_AVISOS_VIDA.has(clave)) {
      REFUERZO_AVISOS_VIDA.add(clave)
      console.warn(`[BossTest] No se pudo ajustar la vida de ${jefe.type} (${clave}): ${error}`)
    }
  }
}

// Solo se consultan entidades accesibles; no se fuerzan chunks.
function refuerzoIndexarSiActivo(jefe) {
  if (REFUERZO_JEFES[String(jefe.type)] !== true || jefe.isRemoved()) return
  if (jefe.persistentData.getCompound(REFUERZO_DATOS).getBoolean('activo')) {
    REFUERZO_INDICE.add(jefe)
  }
}

function refuerzoAvisarIndice(error) {
  if (!refuerzoAvisoIndice) {
    refuerzoAvisoIndice = true
    console.warn(`[BossTest] No se pudo reconstruir el índice de encuentros: ${error}`)
  }
}

EntityEvents.spawned(evento => {
  try {
    const entidad = evento.entity
    if (REFUERZO_JEFES[String(entidad.type)] === true) REFUERZO_COLA_APARICIONES.add(entidad)
  } catch (error) {
    refuerzoAvisarIndice(error)
  }
})

ServerEvents.tick(evento => {
  refuerzoTick++
  if (!refuerzoIndiceInicializado) {
    refuerzoIndiceInicializado = true
    try {
      for (const nivel of evento.server.getAllLevels()) {
        for (const entidad of nivel.getAllEntities()) refuerzoIndexarSiActivo(entidad)
      }
    } catch (error) {
      refuerzoAvisarIndice(error)
    }
  }

  // La cola se reconcilia fuera de EntityEvents.spawned, sin modificar el mundo.
  const pendientes = Array.from(REFUERZO_COLA_APARICIONES)
  REFUERZO_COLA_APARICIONES.clear()
  for (const entidad of pendientes) {
    try {
      refuerzoIndexarSiActivo(entidad)
    } catch (error) {
      refuerzoAvisarIndice(error)
    }
  }

  // Después de los ticks de entidades, observa también cambios externos de PowerScale.
  for (const jefe of REFUERZO_INDICE) {
    if (jefe.isRemoved()) {
      REFUERZO_INDICE.delete(jefe)
      REFUERZO_ESTADO_VIDA.delete(jefe)
      REFUERZO_ULTIMO_PULSO.delete(jefe)
      continue
    }
    refuerzoAjustarVida(jefe)
    const ultimo = REFUERZO_ULTIMO_PULSO.get(jefe)
    if (ultimo === undefined) {
      REFUERZO_ULTIMO_PULSO.set(jefe, refuerzoTick)
      continue
    }
    if (refuerzoTick - ultimo < REFUERZO_INTERVALO_REGENERACION) continue
    // Se registra incluso si la puerta está cerrada; nunca se acumulan pulsos.
    REFUERZO_ULTIMO_PULSO.set(jefe, refuerzoTick)
    if (String(jefe.type) === 'minecraft:ender_dragon') continue
    try {
      const datos = jefe.persistentData.getCompound(REFUERZO_DATOS)
      const muertes = datos.getInt('muertes')
      const base = Number(datos.getDouble('base'))
      if (!datos.getBoolean('activo') || !datos.getBoolean('base_capturada') ||
          muertes < 1 || !isFinite(base) || base <= 0) continue
      const tasa = REFUERZO_TASAS_REGENERACION[Math.min(8, muertes) - 1]
      refuerzoCurar(jefe, base * tasa / 100)
    } catch (error) {
      refuerzoAvisarPuerta(String(jefe.type), `no se pudo procesar el pulso: ${error}`)
    }
  }
})

EntityEvents.afterHurt(evento => {
  try {
    const jefe = evento.entity
    if (REFUERZO_JEFES[String(jefe.type)] !== true || !(evento.damage > 0)) return
    const jugador = evento.source.player
    if (!jugador) return

    const datos = jefe.persistentData.getCompound(REFUERZO_DATOS)
    const ahora = Date.now()
    if (!datos.getBoolean('activo')) {
      datos.putBoolean('activo', true)
      datos.putDouble('inicio', ahora)
      datos.putInt('muertes', 0)
    }
    const participantes = datos.getCompound(REFUERZO_PARTICIPANTES)
    const uuid = String(jugador.getProfile().getId())
    participantes.putDouble(uuid, ahora)
    datos.put(REFUERZO_PARTICIPANTES, participantes)
    datos.putDouble('ultimo_golpe', ahora)
    jefe.persistentData.put(REFUERZO_DATOS, datos)
    REFUERZO_INDICE.add(jefe)

    if (!datos.getBoolean('base_capturada')) {
      jefe.server.scheduleInTicks(REFUERZO_RETRASO_BASE, () => {
        try {
          const actuales = jefe.persistentData.getCompound(REFUERZO_DATOS)
          if (!actuales.getBoolean('activo') || actuales.getBoolean('base_capturada') || jefe.isRemoved()) return
          const base = Number(jefe.getMaxHealth())
          if (!isFinite(base) || base <= 0) throw new Error('vida máxima no válida')
          actuales.putDouble('base', base)
          actuales.putBoolean('base_capturada', true)
          jefe.persistentData.put(REFUERZO_DATOS, actuales)
        } catch (error) {
          if (!refuerzoAvisoBase) {
            refuerzoAvisoBase = true
            console.warn(`[BossTest] No se pudo capturar la vida base: ${error}`)
          }
        }
      })
    }
  } catch (error) {
    if (!refuerzoAvisoParticipacion) {
      refuerzoAvisoParticipacion = true
      console.warn(`[BossTest] No se pudo registrar la participación: ${error}`)
    }
  }
})

// La causa de muerte no importa: solo cuentan participantes ya registrados.
EntityEvents.death(evento => {
  try {
    const jugador = evento.entity
    if (String(jugador.type) !== 'minecraft:player') return
    const nivel = jugador.level
    const dimension = String(nivel.dimension)
    const uuid = String(jugador.getProfile().getId())
    const ahora = Date.now()
    const cercanos = nivel.getEntities(jugador, jugador.boundingBox.inflate(REFUERZO_RADIO_MUERTE))
    cercanos.forEach(jefe => {
      try {
        if (REFUERZO_JEFES[String(jefe.type)] !== true) return
        if (String(jefe.level.dimension) !== dimension) return
        if (jugador.distanceTo(jefe.x, jefe.y, jefe.z) > REFUERZO_RADIO_MUERTE) return
        const datos = jefe.persistentData.getCompound(REFUERZO_DATOS)
        if (!datos.getBoolean('activo')) return
        const participantes = datos.getCompound(REFUERZO_PARTICIPANTES)
        if (!participantes.contains(uuid)) return
        datos.putInt('muertes', datos.getInt('muertes') + 1)
        datos.putDouble('ultima_muerte', ahora)
        jefe.persistentData.put(REFUERZO_DATOS, datos)
        if (String(jefe.type) !== 'minecraft:ender_dragon') {
          refuerzoCurar(jefe, Number(jefe.getMaxHealth()) * REFUERZO_CURACION_MUERTE)
        }
      } catch (error) {
        refuerzoAvisarMuerte(error)
      }
    })
  } catch (error) {
    refuerzoAvisarMuerte(error)
  }
})

function refuerzoAvisarMuerte(error) {
  if (!refuerzoAvisoMuerte) {
    refuerzoAvisoMuerte = true
    console.warn(`[BossTest] No se pudo registrar una muerte de participante: ${error}`)
  }
}
