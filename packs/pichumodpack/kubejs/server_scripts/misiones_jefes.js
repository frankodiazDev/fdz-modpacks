// Boss mission participation credit by damaging players.
// Event-based detection; no per-tick entity scan.
const MISION_BOSSES = {
  'mowziesmobs:frostmaw': ['04E802239012C1DB', 'Frostmaw'],
  'block_factorys_bosses:sandworm': ['787931E4708F3EFB', 'Sirok'],
  'minecraft:wither': ['634C033322301EC7', 'Wither'],
  'block_factorys_bosses:underworld_knight': ['7A3114CEE1418B3D', 'Helvar'],
  'irons_spellbooks:dead_king': ['3F3815CD43ED9183', 'The Dead King'],
  'cataclysm:maledictus': ['6A5C6A191B4F6BED', 'Maledictus'],
  'block_factorys_bosses:kraken': ['3CCAF3F11D498CEF', 'Nerakyss'],
  'cataclysm:the_harbinger': ['2E88B91C2A3745E2', 'The Harbinger'],
  'cataclysm:ancient_remnant': ['319BE321C601494E', 'Ancient Remnant'],
  'cataclysm:the_leviathan': ['2F8B4E1320B6FEB3', 'The Leviathan'],
  'cataclysm:netherite_monstrosity': ['5D28DDDCE26D1EB0', 'Netherite Monstrosity'],
  'cataclysm:ignis': ['1B519C4AF7138BD9', 'Ignis'],
  'minecraft:elder_guardian': ['07A79657E33CAA8F', 'Elder Guardian'],
  'mowziesmobs:ferrous_wroughtnaut': ['036EDC8758DA2348', 'Ferrous Wroughtnaut'],
  'mowziesmobs:umvuthi': ['0B3A202FD818DB95', 'Umvuthi'],
  'mowziesmobs:sculptor': ['09984FEDBA85D2E2', 'Tongbi'],
  'block_factorys_bosses:yeti': ['0539D7DDEDD7864C', 'Skor'],
  'block_factorys_bosses:infernal_dragon': ['06D23283C4A4C192', 'Ashlord'],
  'cataclysm:scylla': ['02923C80CC332569', 'Scylla'],
  'minecraft:warden': ['0BFD699B59741A45', 'Warden'],
  'block_factorys_bosses:pirate_captain': ['086F0BD0FF2B4521', 'Pirate Captain'],
  'irons_spellbooks:archevoker': ['009F5BD973CC3A46', 'Archevoker'],
  'irons_spellbooks:citadel_keeper': ['08056DCFA9658E63', 'Ancient Knight'],
  'cataclysm:wadjet': ['0E19074C986F6028', 'Wadjet'],
  'galosphere:berserker': ['0E6EC73C29BE5AA3', 'Berserker'],
  'cataclysm:amethyst_crab': ['0C564C7633E41EDF', 'Amethyst Crab'],
  'cataclysm:the_prowler': ['0A984B0569ABE3E2', 'The Prowler'],
  'cataclysm:aptrgangr': ['033C452A52CABF98', 'Aptrgangr'],
  'cataclysm:kobolediator': ['066E47682CE58A5F', 'Kobolediator'],
  'cataclysm:clawdian': ['0C5EF8F997438B65', 'Clawdian']
}
const MISION_FIGHT_TIMEOUT = 60000
EntityEvents.afterHurt(event => {
  const boss = event.entity
  const entry = MISION_BOSSES[String(boss.type)]
  if (!entry) return
  const player = event.source.player
  if (!player) return
  const data = boss.persistentData
  const now = Date.now()
  if (now - data.getDouble('pack_mision_last_hit') > MISION_FIGHT_TIMEOUT) data.remove('pack_mision_participants')
  const participants = data.getCompound('pack_mision_participants')
  participants.putBoolean(String(player.username), true)
  data.put('pack_mision_participants', participants)
  data.putDouble('pack_mision_last_hit', now)
})
EntityEvents.death(event => {
  const boss = event.entity
  const entry = MISION_BOSSES[String(boss.type)]
  if (!entry) return
  const participants = boss.persistentData.getCompound('pack_mision_participants')
  boss.server.players.forEach(player => {
    if (participants.getBoolean(String(player.username))) {
      const key = 'fdz_hecho_' + entry[0]
      player.persistentData.putString(key, 'Derrotar a ' + entry[1])
    }
  })
})
