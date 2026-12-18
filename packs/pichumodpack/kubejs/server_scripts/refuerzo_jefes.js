// Refuerzo parcial: daño atribuible y registro inicial de encuentros.
const REFUERZO_MULTIPLICADOR_DANO = 1.6
const REFUERZO_RADIO_MUERTE = 64
const REFUERZO_ABANDONO_MS = 300000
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
NativeEvents.onEvent(REFUERZO_PRIORIDAD.LOWEST, REFUERZO_EVENTO_DANO, e => refuerzoManejarDano(e))

function refuerzoManejarDano(refuerzoDanoEvento) {
  try {
    const refuerzoDanoVictima = refuerzoDanoEvento.getEntity()
    if (REFUERZO_JEFES[String(refuerzoDanoVictima.type)] === true) return
    const refuerzoDanoContenedor = refuerzoDanoEvento.getContainer()
    const refuerzoDanoCausante = refuerzoDanoContenedor.getSource().getEntity()
    if (!refuerzoDanoCausante || REFUERZO_JEFES[String(refuerzoDanoCausante.type)] !== true) return
    const refuerzoDanoCantidad = refuerzoDanoContenedor.getNewDamage()
    if (refuerzoDanoCantidad > 0) refuerzoDanoContenedor.setNewDamage(refuerzoDanoCantidad * REFUERZO_MULTIPLICADOR_DANO)
  } catch (refuerzoDanoError) {
    if (!refuerzoAvisoDano) {
      refuerzoAvisoDano = true
      console.warn(`[BossTest] No se pudo aplicar el refuerzo de daño: ${refuerzoDanoError}`)
    }
  }
}

// Datos propios persistentes; los demás scripts conservan sus propias claves.
const REFUERZO_DATOS = 'pichucraft_refuerzo'
const REFUERZO_PARTICIPANTES = 'participantes'
const REFUERZO_RETRASO_BASE = 1
let refuerzoAvisoParticipacion = false
let refuerzoAvisoBase = false
let refuerzoAvisoIndice = false
let refuerzoAvisoMuerte = false
let refuerzoAvisoAbandono = false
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

// Cada lectura es obligatoria, incluso cuando otra condición ya cierra la puerta.
// Los nombres son candidatos: una API ausente nunca se interpreta como estado seguro.
const REFUERZO_PUERTAS = {
  'mowziesmobs:frostmaw': [['isActive', 'bool', true], ['getAnimation', 'enum', ['NO_ANIMATION']]],
  'block_factorys_bosses:sandworm': [['getPhase', 'num', [0]], ['isBuried', 'bool', false], ['isDying', 'bool', false], ['getActiveState', 'enum', ['IDLE']]],
  'block_factorys_bosses:kraken': [['getPhase', 'num', [0, 2]], ['isHidden', 'bool', false], ['isDying', 'bool', false], ['getState', 'noenum', ['DEATH']]],
  'block_factorys_bosses:underworld_knight': [['getPhase', 'num', [0, 2, 3]], ['isCinematic', 'bool', false], ['isInvulnerable', 'bool', false], ['getState', 'enum', ['IDLE', 'KNOCKED_DOWN']]],
  'irons_spellbooks:dead_king': [['isFinalPhase', 'bool', true]],
  'cataclysm:maledictus': [['getAttackState', 'num', [0]]],
  'cataclysm:ancient_remnant': [['isAwake', 'bool', true], ['getAttackState', 'num', [0]]],
  'cataclysm:the_harbinger': [['isActive', 'bool', true], ['isCharging', 'bool', false], ['getAnimation', 'null']],
  'cataclysm:the_leviathan': [['getAnimation', 'null']],
  'cataclysm:scylla': [['isActive', 'bool', true], ['getAttackState', 'num', [0]], ['getPhase', 'scylla']],
  'cataclysm:ignis': [['getAnimation', 'null'], ['isBlocking', 'bool', false], ['getPhase', 'ignis']],
  'cataclysm:netherite_monstrosity': [['isAwake', 'bool', true], ['isSleeping', 'bool', false], ['getAttackState', 'num', [0]]],
  'mowziesmobs:ferrous_wroughtnaut': [['isActive', 'bool', true], ['isVulnerable', 'bool', true]],
  'mowziesmobs:umvuthi': [['getAbility', 'null'], ['hasSunblock', 'bool', false], ['isTrading', 'bool', false]],
  'mowziesmobs:sculptor': [['isFighting', 'bool', true], ['isTrial', 'bool', false], ['isTrading', 'bool', false], ['getAbility', 'null']],
  'block_factorys_bosses:yeti': [['getState', 'num', [2, 5]], ['getYetiState', 'enum', ['IDLE']]],
  'block_factorys_bosses:infernal_dragon': [['isCinematic', 'bool', false], ['isDead', 'bool', false], ['getPhase', 'nonum', [-1, 1, 4]], ['getSpawnTime', 'max', 0]],
  'minecraft:warden': [['getPose', 'noenum', ['DIGGING', 'EMERGING']]],
  'irons_spellbooks:fire_boss': [['isSpawning', 'bool', false], ['isDespawning', 'bool', false], ['isHalfHealthAttack', 'bool', false]],
  'irons_spellbooks:citadel_keeper': [['isRising', 'bool', false]],
  'cataclysm:ender_guardian': [['getAnimation', 'noenum', ['GUARDIAN_MASS_DESTRUCTION']]],
  'cataclysm:ignited_revenant': [['getAnimation', 'null']],
  'cataclysm:wadjet': [['isAwake', 'bool', true], ['getAttackState', 'num', [0]]],
  'cataclysm:ender_golem': [['isAwake', 'bool', true], ['getAnimation', 'noenum', ['VOID_RUNE_ATTACK']]],
  'cataclysm:kobolediator': [['isAwake', 'bool', true], ['getAttackState', 'num', [0]]],
  'cataclysm:amethyst_crab': [['getAnimation', 'noenum', ['CRAB_BURROW']]],
  'galosphere:berserker': [['getPhase', 'enum', ['IDLING']], ['isStationary', 'bool', false]]
}

function refuerzoPuertaCandidata(jefe, tipo, condiciones) {
  let segura = true
  for (const condicion of condiciones) {
    const lectura = refuerzoLeer(jefe, condicion[0])
    let valor = lectura.value
    const clase = condicion[1]
    if (!lectura.ok ||
        (clase === 'bool' && typeof valor !== 'boolean') ||
        (['num', 'nonum', 'max', 'scylla', 'ignis'].includes(clase) &&
          (typeof valor !== 'number' || !isFinite(valor)))) {
      refuerzoAvisarPuerta(tipo, `API no disponible o inválida: ${condicion[0]}`)
      segura = false
      continue
    }
    if (clase === 'enum' || clase === 'noenum') {
      if (clase === 'noenum' && condicion[0] === 'getAnimation' && valor === null) continue
      const nombre = refuerzoLeer(valor, 'name')
      if (!nombre.ok || nombre.value === null || nombre.value === undefined) {
        refuerzoAvisarPuerta(tipo, `nombre de estado no disponible: ${condicion[0]}`)
        segura = false
        continue
      }
      valor = String(nombre.value)
      if (clase === 'enum' ? !condicion[2].includes(valor) : condicion[2].includes(valor)) segura = false
    } else if (clase === 'bool' && valor !== condicion[2]) segura = false
    else if (clase === 'null' && valor !== null) segura = false
    else if (clase === 'num' && !condicion[2].includes(valor)) segura = false
    else if (clase === 'nonum' && condicion[2].includes(valor)) segura = false
    else if (clase === 'max' && valor > condicion[2]) segura = false
    else if (clase === 'scylla' || clase === 'ignis') {
      if (clase === 'scylla' && valor === 2) continue
      const vida = refuerzoLeer(jefe, 'getHealth')
      const maxima = refuerzoLeer(jefe, 'getMaxHealth')
      if (!vida.ok || !maxima.ok || typeof vida.value !== 'number' ||
          typeof maxima.value !== 'number' || !isFinite(vida.value) ||
          !isFinite(maxima.value) || maxima.value <= 0) {
        refuerzoAvisarPuerta(tipo, 'no se pudo comprobar vida y vida máxima')
        segura = false
      } else if (clase === 'scylla') {
        if (valor === 0 && !(vida.value > Math.fround(maxima.value * Math.fround(0.6666667)))) segura = false
        else if (valor === 1 && !(vida.value > Math.fround(maxima.value * Math.fround(0.33333334)))) segura = false
        else if (valor !== 0 && valor !== 1 && valor !== 2) segura = false
      } else if (valor === 0) {
        if (!(vida.value > maxima.value * 2 / 3)) segura = false
      } else if (valor === 1) {
        if (!(vida.value > maxima.value / 3)) segura = false
      } else segura = false
    }
  }
  return segura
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
      tipo !== 'cataclysm:the_prowler' && tipo !== 'cataclysm:aptrgangr' &&
      !REFUERZO_PUERTAS[tipo]) {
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
  if (REFUERZO_PUERTAS[tipo]) return refuerzoPuertaCandidata(jefe, tipo, REFUERZO_PUERTAS[tipo])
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

// Retira únicamente el modificador propio, sin alterar los de otros sistemas.
function refuerzoRetirarVida(jefe) {
  const atributos = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
  const ubicacion = Java.loadClass('net.minecraft.resources.ResourceLocation')
  const atributo = jefe.getAttribute(atributos.MAX_HEALTH)
  if (!atributo || typeof atributo.removeModifier !== 'function') {
    throw new Error('API de modificador MAX_HEALTH no disponible')
  }
  atributo.removeModifier(ubicacion.fromNamespaceAndPath('pichucraft', 'boss_health_boost'))
}

function refuerzoAbandono(jefe, servidor) {
  try {
    if (!jefe.isAlive()) return false
    const datos = jefe.persistentData.getCompound(REFUERZO_DATOS)
    if (!datos.getBoolean('activo')) {
      REFUERZO_INDICE.delete(jefe)
      REFUERZO_ESTADO_VIDA.delete(jefe)
      REFUERZO_ULTIMO_PULSO.delete(jefe)
      return true
    }
    const participantes = datos.getCompound(REFUERZO_PARTICIPANTES)
    let presente = false
    for (const jugador of servidor.players) {
      if (!participantes.contains(String(jugador.getProfile().getId())) ||
          !jugador.isAlive() || jugador.isSpectator() ||
          String(jugador.level.dimension) !== String(jefe.level.dimension)) continue
      if (jugador.distanceTo(jefe.x, jefe.y, jefe.z) <= REFUERZO_RADIO_MUERTE) {
        presente = true
        break
      }
    }
    if (presente) {
      if (datos.contains('sin_participantes_desde')) {
        datos.remove('sin_participantes_desde')
        jefe.persistentData.put(REFUERZO_DATOS, datos)
      }
      return false
    }
    const ahora = Date.now()
    if (!datos.contains('sin_participantes_desde') ||
        ahora < Number(datos.getDouble('sin_participantes_desde'))) {
      datos.putDouble('sin_participantes_desde', ahora)
      jefe.persistentData.put(REFUERZO_DATOS, datos)
      return false
    }
    if (ahora - Number(datos.getDouble('sin_participantes_desde')) < REFUERZO_ABANDONO_MS) return false
    refuerzoRetirarVida(jefe)
    datos.putBoolean('activo', false)
    datos.remove(REFUERZO_PARTICIPANTES)
    datos.remove('muertes')
    datos.remove('base')
    datos.remove('base_capturada')
    datos.remove('inicio')
    datos.remove('ultimo_golpe')
    datos.remove('ultima_muerte')
    datos.remove('sin_participantes_desde')
    jefe.persistentData.put(REFUERZO_DATOS, datos)
    REFUERZO_INDICE.delete(jefe)
    REFUERZO_ESTADO_VIDA.delete(jefe)
    REFUERZO_ULTIMO_PULSO.delete(jefe)
    return true
  } catch (error) {
    if (!refuerzoAvisoAbandono) {
      refuerzoAvisoAbandono = true
      console.warn(`[BossTest] No se pudo comprobar o cerrar el abandono: ${error}`)
    }
    return true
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

EntityEvents.spawned(e => refuerzoManejarSpawn(e))

function refuerzoManejarSpawn(refuerzoAparicionEvento) {
  try {
    const refuerzoAparicionEntidad = refuerzoAparicionEvento.entity
    if (REFUERZO_JEFES[String(refuerzoAparicionEntidad.type)] === true) REFUERZO_COLA_APARICIONES.add(refuerzoAparicionEntidad)
  } catch (refuerzoAparicionError) {
    refuerzoAvisarIndice(refuerzoAparicionError)
  }
}

ServerEvents.tick(e => refuerzoManejarTick(e))

function refuerzoManejarTick(refuerzoTickEvento) {
  refuerzoTick++
  if (!refuerzoIndiceInicializado) {
    refuerzoIndiceInicializado = true
    try {
      for (const refuerzoTickNivel of refuerzoTickEvento.server.getAllLevels()) {
        for (const refuerzoTickEntidadInicial of refuerzoTickNivel.getAllEntities()) refuerzoIndexarSiActivo(refuerzoTickEntidadInicial)
      }
    } catch (refuerzoTickErrorInicial) {
      refuerzoAvisarIndice(refuerzoTickErrorInicial)
    }
  }

  // La cola se reconcilia fuera de EntityEvents.spawned, sin modificar el mundo.
  const refuerzoTickPendientes = Array.from(REFUERZO_COLA_APARICIONES)
  REFUERZO_COLA_APARICIONES.clear()
  for (const refuerzoTickEntidadPendiente of refuerzoTickPendientes) {
    try {
      refuerzoIndexarSiActivo(refuerzoTickEntidadPendiente)
    } catch (refuerzoTickErrorPendiente) {
      refuerzoAvisarIndice(refuerzoTickErrorPendiente)
    }
  }

  // Después de los ticks de entidades, observa también cambios externos de PowerScale.
  for (const refuerzoTickJefe of REFUERZO_INDICE) {
    if (refuerzoTickJefe.isRemoved()) {
      REFUERZO_INDICE.delete(refuerzoTickJefe)
      REFUERZO_ESTADO_VIDA.delete(refuerzoTickJefe)
      REFUERZO_ULTIMO_PULSO.delete(refuerzoTickJefe)
      continue
    }
    if (refuerzoAbandono(refuerzoTickJefe, refuerzoTickEvento.server)) continue
    refuerzoAjustarVida(refuerzoTickJefe)
    const refuerzoTickUltimo = REFUERZO_ULTIMO_PULSO.get(refuerzoTickJefe)
    if (refuerzoTickUltimo === undefined) {
      REFUERZO_ULTIMO_PULSO.set(refuerzoTickJefe, refuerzoTick)
      continue
    }
    if (refuerzoTick - refuerzoTickUltimo < REFUERZO_INTERVALO_REGENERACION) continue
    // Se registra incluso si la puerta está cerrada; nunca se acumulan pulsos.
    REFUERZO_ULTIMO_PULSO.set(refuerzoTickJefe, refuerzoTick)
    if (String(refuerzoTickJefe.type) === 'minecraft:ender_dragon') continue
    try {
      const refuerzoTickDatos = refuerzoTickJefe.persistentData.getCompound(REFUERZO_DATOS)
      const refuerzoTickMuertes = refuerzoTickDatos.getInt('muertes')
      const refuerzoTickBase = Number(refuerzoTickDatos.getDouble('base'))
      if (!refuerzoTickDatos.getBoolean('activo') || !refuerzoTickDatos.getBoolean('base_capturada') ||
          refuerzoTickMuertes < 1 || !isFinite(refuerzoTickBase) || refuerzoTickBase <= 0) continue
      const refuerzoTickTasa = REFUERZO_TASAS_REGENERACION[Math.min(8, refuerzoTickMuertes) - 1]
      refuerzoCurar(refuerzoTickJefe, refuerzoTickBase * refuerzoTickTasa / 100)
    } catch (refuerzoTickErrorPulso) {
      refuerzoAvisarPuerta(String(refuerzoTickJefe.type), `no se pudo procesar el pulso: ${refuerzoTickErrorPulso}`)
    }
  }
}

EntityEvents.afterHurt(e => refuerzoManejarGolpe(e))

function refuerzoManejarGolpe(refuerzoGolpeEvento) {
  try {
    const refuerzoGolpeJefe = refuerzoGolpeEvento.entity
    if (REFUERZO_JEFES[String(refuerzoGolpeJefe.type)] !== true || !(refuerzoGolpeEvento.damage > 0)) return
    const refuerzoGolpeJugador = refuerzoGolpeEvento.source.player
    if (!refuerzoGolpeJugador) return

    const refuerzoGolpeDatos = refuerzoGolpeJefe.persistentData.getCompound(REFUERZO_DATOS)
    const refuerzoGolpeAhora = Date.now()
    if (!refuerzoGolpeDatos.getBoolean('activo')) {
      refuerzoGolpeDatos.putBoolean('activo', true)
      refuerzoGolpeDatos.putDouble('inicio', refuerzoGolpeAhora)
      refuerzoGolpeDatos.putInt('muertes', 0)
    }
    const refuerzoGolpeParticipantes = refuerzoGolpeDatos.getCompound(REFUERZO_PARTICIPANTES)
    const refuerzoGolpeUuid = String(refuerzoGolpeJugador.getProfile().getId())
    refuerzoGolpeParticipantes.putDouble(refuerzoGolpeUuid, refuerzoGolpeAhora)
    refuerzoGolpeDatos.put(REFUERZO_PARTICIPANTES, refuerzoGolpeParticipantes)
    refuerzoGolpeDatos.putDouble('ultimo_golpe', refuerzoGolpeAhora)
    refuerzoGolpeJefe.persistentData.put(REFUERZO_DATOS, refuerzoGolpeDatos)
    REFUERZO_INDICE.add(refuerzoGolpeJefe)

    if (!refuerzoGolpeDatos.getBoolean('base_capturada')) {
      refuerzoGolpeJefe.server.scheduleInTicks(REFUERZO_RETRASO_BASE, () => refuerzoCapturarB(refuerzoGolpeJefe))
    }
  } catch (refuerzoGolpeError) {
    if (!refuerzoAvisoParticipacion) {
      refuerzoAvisoParticipacion = true
      console.warn(`[BossTest] No se pudo registrar la participación: ${refuerzoGolpeError}`)
    }
  }
}

function refuerzoCapturarB(jefe) {
  try {
    const refuerzoCapturaDatos = jefe.persistentData.getCompound(REFUERZO_DATOS)
    if (!refuerzoCapturaDatos.getBoolean('activo') || refuerzoCapturaDatos.getBoolean('base_capturada') || jefe.isRemoved()) return
    const refuerzoCapturaBase = Number(jefe.getMaxHealth())
    if (!isFinite(refuerzoCapturaBase) || refuerzoCapturaBase <= 0) throw new Error('vida máxima no válida')
    refuerzoCapturaDatos.putDouble('base', refuerzoCapturaBase)
    refuerzoCapturaDatos.putBoolean('base_capturada', true)
    jefe.persistentData.put(REFUERZO_DATOS, refuerzoCapturaDatos)
  } catch (refuerzoCapturaError) {
    if (!refuerzoAvisoBase) {
      refuerzoAvisoBase = true
      console.warn(`[BossTest] No se pudo capturar la vida base: ${refuerzoCapturaError}`)
    }
  }
}

// La causa de muerte no importa: solo cuentan participantes ya registrados.
EntityEvents.death(e => refuerzoManejarMuerte(e))

function refuerzoManejarMuerte(refuerzoMuerteEvento) {
  try {
    const refuerzoMuerteJugador = refuerzoMuerteEvento.entity
    if (String(refuerzoMuerteJugador.type) !== 'minecraft:player') return
    const refuerzoMuerteNivel = refuerzoMuerteJugador.level
    const refuerzoMuerteDimension = String(refuerzoMuerteNivel.dimension)
    const refuerzoMuerteUuid = String(refuerzoMuerteJugador.getProfile().getId())
    const refuerzoMuerteAhora = Date.now()
    const refuerzoMuerteCercanos = refuerzoMuerteNivel.getEntities(refuerzoMuerteJugador, refuerzoMuerteJugador.boundingBox.inflate(REFUERZO_RADIO_MUERTE))
    refuerzoMuerteCercanos.forEach(refuerzoCercanoJefe => refuerzoProcesarMuerteCercano(refuerzoCercanoJefe, refuerzoMuerteJugador, refuerzoMuerteDimension, refuerzoMuerteUuid, refuerzoMuerteAhora))
  } catch (refuerzoMuerteError) {
    refuerzoAvisarMuerte(refuerzoMuerteError)
  }
}

function refuerzoProcesarMuerteCercano(refuerzoCercanoJefe, refuerzoMuerteJugador, refuerzoMuerteDimension, refuerzoMuerteUuid, refuerzoMuerteAhora) {
  try {
    if (REFUERZO_JEFES[String(refuerzoCercanoJefe.type)] !== true) return
    if (String(refuerzoCercanoJefe.level.dimension) !== refuerzoMuerteDimension) return
    if (refuerzoMuerteJugador.distanceTo(refuerzoCercanoJefe.x, refuerzoCercanoJefe.y, refuerzoCercanoJefe.z) > REFUERZO_RADIO_MUERTE) return
    const refuerzoCercanoDatos = refuerzoCercanoJefe.persistentData.getCompound(REFUERZO_DATOS)
    if (!refuerzoCercanoDatos.getBoolean('activo')) return
    const refuerzoCercanoParticipantes = refuerzoCercanoDatos.getCompound(REFUERZO_PARTICIPANTES)
    if (!refuerzoCercanoParticipantes.contains(refuerzoMuerteUuid)) return
    refuerzoCercanoDatos.putInt('muertes', refuerzoCercanoDatos.getInt('muertes') + 1)
    refuerzoCercanoDatos.putDouble('ultima_muerte', refuerzoMuerteAhora)
    refuerzoCercanoJefe.persistentData.put(REFUERZO_DATOS, refuerzoCercanoDatos)
    if (String(refuerzoCercanoJefe.type) !== 'minecraft:ender_dragon') {
      refuerzoCurar(refuerzoCercanoJefe, Number(refuerzoCercanoJefe.getMaxHealth()) * REFUERZO_CURACION_MUERTE)
    }
  } catch (refuerzoCercanoError) {
    refuerzoAvisarMuerte(refuerzoCercanoError)
  }
}

function refuerzoAvisarMuerte(error) {
  if (!refuerzoAvisoMuerte) {
    refuerzoAvisoMuerte = true
    console.warn(`[BossTest] No se pudo registrar una muerte de participante: ${error}`)
  }
}
