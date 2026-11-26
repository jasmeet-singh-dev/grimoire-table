import type { Script } from '../types'
import { officialScripts } from './clocktower'
import { act, say } from './clocktowerNight'

const EYES_SHUT = act('Make sure everyone has their eyes shut.')

// Werewolf as on our printed cards (werewolfcards.pdf): the rules card, the
// moderator's night order and each card's text. The earlier variant with Cupid,
// Defender, Nurse and Scapegoat is in game-scripts/werewolf-cupid-nurse.json.
export const werewolfScript: Script = {
  id: 'werewolf',
  name: 'Werewolf',
  voting: 'majority',
  dayStyle: 'seconded',
  callEveryRole: true,
  deathsAt: 'dawn',
  teams: [
    { id: 'villagers', label: 'Villagers', alignment: 'good' },
    { id: 'werewolves', label: 'Werewolves', alignment: 'evil' },
  ],
  introduction: [
    say('Villagers win if they kill all the werewolves. Werewolves win when there are as many werewolves as villagers left: one and one, two and two, and so on.'),
    say('During the night everyone sleeps, and the werewolves kill a victim. On the first night, their victim is me, the moderator. The Seer and the other roles also act at night.'),
    say('During the day everyone talks: tell the truth, lie, bluff, say who you are. Anything goes.'),
    say('Anyone alive may nominate a suspect, and another player must second the nomination before we vote. Everyone alive then votes. If more than half of the living vote yes, that player is lynched at once, and the day is over.'),
  ],
  nightSteps: [
    {
      id: 'nightfall',
      name: 'Nightfall',
      firstNight: 0,
      otherNight: 0,
      firstNightLines: [say("It's night, everyone close your eyes."), EYES_SHUT],
      otherNightLines: [say("It's night, everyone close your eyes."), EYES_SHUT],
    },
    {
      id: 'daytime',
      name: 'Daytime',
      firstNight: 100,
      otherNight: 100,
      firstNightLines: [
        say("It's daytime, everyone open your eyes."),
        act("Nobody died: the first night's victim was the moderator."),
      ],
      otherNightLines: [
        say("It's daytime, everyone open your eyes."),
        act("Reveal who was killed by the Werewolves and the Witch, if anyone. Don't reveal the role they were."),
        act('To each player who died, say the same words, Hunter or not, so the words give nothing away:'),
        say('[Name], you have died. If your card lets you act when you die, do it now: point at someone, or shake your head.'),
        act('Wait a few seconds. If they point (the Hunter), that player dies too: say the same words to them.'),
      ],
    },
  ],
  roles: [
    { id: 'villager', name: 'Villager', teamId: 'villagers', multiple: true, ability: 'No special power. Find the werewolves and lynch them.' },
    {
      id: 'mason',
      name: 'Mason',
      teamId: 'villagers',
      multiple: true,
      ability: 'There are 2 or 3 masons, wake up first night only to discover each other.',
      setupCount: { optional: true, table: [{ from: 0, count: 2 }, { from: 12, count: 3 }] },
      firstNight: 10,
      firstNightLines: [say('Masons, open your eyes.'), act('Let them see each other.'), say('Masons, close your eyes.')],
    },
    {
      id: 'bodyguard',
      name: 'Bodyguard',
      teamId: 'villagers',
      ability: 'Human. Protects one (not self) against werewolves per night.',
      reminders: ['Protected'],
      nightTargets: 1,
      protects: 'demon',
      notSelf: true,
      targetToken: { label: 'Protected', until: 'dawn' },
      firstNight: 20,
      otherNight: 20,
      firstNightLines: [
        say('Bodyguard, open your eyes.'),
        say('Bodyguard, protect someone.'),
        act('Not themselves.'),
        say('Bodyguard, close your eyes.'),
      ],
      otherNightLines: [
        say('Bodyguard, open your eyes.'),
        say('Bodyguard, protect someone.'),
        act('Not themselves.'),
        say('Bodyguard, close your eyes.'),
      ],
    },
    {
      id: 'werewolf',
      name: 'Werewolf',
      teamId: 'werewolves',
      multiple: true,
      ability: 'During the night kill off the Villagers and humans.',
      reminders: ['Victim'],
      nightTargets: 1,
      kills: true,
      killsFrom: 2,
      targetToken: { label: 'Victim', until: 'dawn' },
      setupCount: { table: [{ from: 0, count: 1 }, { from: 7, count: 2 }, { from: 12, count: 3 }, { from: 19, count: 4 }] },
      firstNight: 30,
      otherNight: 30,
      firstNightLines: [
        say('Werewolves, open your eyes.'),
        act("Let them see each other. Tonight's victim is the moderator, so nobody dies."),
        say('Werewolves, close your eyes.'),
        EYES_SHUT,
      ],
      otherNightLines: [
        say('Werewolves, open your eyes.'),
        say('Werewolves, choose a victim.'),
        act('Make sure you know who the victim is.'),
        say('Werewolves, close your eyes.'),
        EYES_SHUT,
      ],
    },
    {
      id: 'seer',
      name: 'Seer',
      teamId: 'villagers',
      ability: "During the night, point to someone and the moderator will let you know with thumbs up or down if they're a werewolf or not.",
      reminders: ['Seen'],
      nightTargets: 1,
      nightInfo: 'is-evil',
      targetToken: { label: 'Seen', until: 'never' },
      setupCount: { table: [{ from: 0, count: 1 }] },
      firstNight: 40,
      otherNight: 40,
      firstNightLines: [
        say('Seer, open your eyes.'),
        say('Seer, point at someone.'),
        act('Thumbs up if they are a werewolf, thumbs down if not.'),
        say('Seer, close your eyes.'),
      ],
      otherNightLines: [
        say('Seer, open your eyes.'),
        say('Seer, point at someone.'),
        act('Thumbs up if they are a werewolf, thumbs down if not.'),
        say('Seer, close your eyes.'),
      ],
    },
    {
      id: 'witch',
      name: 'Witch',
      teamId: 'villagers',
      ability: 'Human. May once heal someone from death and may once kill someone.',
      reminders: ['Healed', 'Poisoned', 'Heal used', 'Kill used'],
      nightTargets: 1,
      kills: true,
      killLimit: 1,
      saves: true,
      saveLimit: 1,
      usedLabels: { save: 'Heal used', kill: 'Kill used' },
      firstNight: 50,
      otherNight: 50,
      // Both questions every night, the same way: whether a potion is used up (or the Witch
      // is dead or not in play) must never show in the moderator's voice or timing.
      firstNightLines: [
        say('Witch, open your eyes.'),
        act("No victim to show tonight: the werewolves' victim was me, the moderator. Show an open, empty hand."),
        say('Do you want to use your poison on someone tonight? Point at them, or shake your head.'),
        act('Ask it the same way every night, even after the poison is used: then they just shake their head.'),
        say('Witch, close your eyes.'),
      ],
      otherNightLines: [
        say('Witch, open your eyes.'),
        act("Point at tonight's victim (the werewolves' choice), so only the Witch sees."),
        say('This player was attacked tonight. Do you want to use your healing potion to save them? Thumbs up, or thumbs down.'),
        say('Do you want to use your poison on someone? Point at them, or shake your head.'),
        act('Ask both questions every night, in the same words and at the same pace, even if a potion is used up: they answer thumbs down or a shake of the head. Nobody should be able to tell from your voice.'),
        act('If they try a potion that is already used, give a silent sign agreed before the game (cross your hands: "it\'s gone") and carry on. Never say it out loud.'),
        say('Witch, close your eyes.'),
      ],
    },
    {
      id: 'hunter',
      name: 'Hunter',
      teamId: 'villagers',
      ability: 'Human. When killed, the hunter gets to retaliate, killing one other player.',
      reminders: ['Shot'],
      onDeath: 'shoot',
    },
  ],
}



/**
 * Mafia: the classic party game, played like our Werewolf (a moderator, every role called
 * every night, nominate → second → a majority lynches). The roles are the ones most
 * groups use: the core (Mafia, Detective, Doctor, Townspeople) plus the common optional
 * ones (Godfather, Roleblocker, Framer, Vigilante, Jester). The Mafia grows with the group:
 * 1 from 5 players, 2 from 7, 3 from 10, 4 from 14; special Mafia roles take one of those seats.
 */
const sameEveryNight = act('Call this every night, in play or not, in the same words, so nobody can tell who is in the game.')
export const mafiaScript: Script = {
  id: 'mafia',
  name: 'Mafia',
  voting: 'majority',
  dayStyle: 'seconded',
  callEveryRole: true,
  deathsAt: 'dawn',
  teams: [
    { id: 'town', label: 'Town', alignment: 'good' },
    { id: 'mafia', label: 'Mafia', alignment: 'evil' },
    { id: 'neutral', label: 'Neutral', alignment: 'other' },
  ],
  introduction: [
    say('The Town wins when every member of the Mafia is dead. The Mafia wins when they are as many as everyone else left alive. The Jester, if we play with one, wins alone by getting themselves lynched.'),
    say('At night everyone closes their eyes. The Mafia wake together and choose someone to kill. The Doctor, the Detective and the others wake when I call them. I call every role every night, even ones that might not be in the game, so listen only for yours.'),
    say('In the morning I tell you who died, but never what they were.'),
    say('By day everyone talks: tell the truth, lie, bluff, accuse. Anyone alive may nominate a suspect, and another player must second the nomination before we vote. If more than half of the living vote yes, that player is lynched at once and the day is over.'),
  ],
  nightSteps: [
    { id: 'nightfall', name: 'Nightfall', firstNight: 0, otherNight: 0, firstNightLines: [say("It's night, everyone close your eyes."), EYES_SHUT], otherNightLines: [say("It's night, everyone close your eyes."), EYES_SHUT] },
    {
      id: 'daytime',
      name: 'Daytime',
      firstNight: 100,
      otherNight: 100,
      firstNightLines: [
        say("It's daytime, everyone open your eyes."),
        act('Say who was killed in the night, if anyone. Never say what they were.'),
      ],
      otherNightLines: [
        say("It's daytime, everyone open your eyes."),
        act('Say who was killed in the night, if anyone. Never say what they were.'),
      ],
    },
  ],
  roles: [
    {
      id: 'townsperson',
      name: 'Townsperson',
      teamId: 'town',
      ability: 'No special power. Talk, think and vote: your vote is how the Town finds the Mafia.',
      multiple: true,
    },
    {
      id: 'detective',
      name: 'Detective',
      teamId: 'town',
      ability: 'Each night, point at a player: the moderator shows thumbs up if they are in the Mafia, thumbs down if not. The Godfather shows up innocent; a player the Framer framed tonight shows up guilty.',
      reminders: ['Investigated'],
      nightTargets: 1,
      notSelf: true,
      nightInfo: 'is-evil',
      targetToken: { label: 'Investigated', until: 'never' },
      setupCount: { table: [{ from: 0, count: 1 }] },
      firstNight: 40,
      otherNight: 40,
      firstNightLines: [say('Detective, open your eyes.'), say('Detective, point at someone you want to investigate.'), act('Thumbs up if they are in the Mafia, thumbs down if not.'), say('Detective, close your eyes.'), sameEveryNight],
      otherNightLines: [say('Detective, open your eyes.'), say('Detective, point at someone you want to investigate.'), act('Thumbs up if they are in the Mafia, thumbs down if not.'), say('Detective, close your eyes.'), sameEveryNight],
    },
    {
      id: 'doctor',
      name: 'Doctor',
      teamId: 'town',
      ability: 'Each night, point at a player other than yourself: if anyone tries to kill them tonight, they survive.',
      reminders: ['Saved'],
      nightTargets: 1,
      notSelf: true,
      protects: 'killers',
      targetToken: { label: 'Saved', until: 'dawn' },
      setupCount: { table: [{ from: 0, count: 1 }] },
      firstNight: 30,
      otherNight: 30,
      firstNightLines: [say('Doctor, open your eyes.'), say('Doctor, point at someone to save tonight.'), act('Not themselves.'), say('Doctor, close your eyes.'), sameEveryNight],
      otherNightLines: [say('Doctor, open your eyes.'), say('Doctor, point at someone to save tonight.'), act('Not themselves.'), say('Doctor, close your eyes.'), sameEveryNight],
    },
    {
      id: 'vigilante',
      name: 'Vigilante',
      teamId: 'town',
      ability: 'Once per game, from the second night, you may shoot a player at night: they die. Choose carefully: you might shoot an innocent.',
      reminders: ['Shot used'],
      nightTargets: 1,
      kills: true,
      killLimit: 1,
      killsFrom: 2,
      usedLabels: { kill: 'Shot used' },
      setupCount: { optional: true, table: [{ from: 8, count: 1 }] },
      firstNight: 50,
      otherNight: 50,
      firstNightLines: [say('Vigilante, open your eyes.'), act('No shot on the first night: just let them see you call.'), say('Vigilante, close your eyes.'), sameEveryNight],
      otherNightLines: [
        say('Vigilante, open your eyes.'),
        say('Do you want to shoot someone tonight? Point at them, or shake your head.'),
        act('Ask the same way even after the shot is used: then they shake their head.'),
        say('Vigilante, close your eyes.'),
        sameEveryNight,
      ],
    },
    {
      id: 'mafioso',
      name: 'Mafioso',
      teamId: 'mafia',
      ability: 'Each night the Mafia wake together and agree on one player to kill. By day, pretend to be part of the Town.',
      reminders: ['Killed'],
      multiple: true,
      nightTargets: 1,
      kills: true,
      // One Mafia member for every 5 players, as the groups you have played with do (2026-11-26):
      // 1 for 5–9, 2 for 10–14, 3 for 15–19, 4 from 20.
      setupCount: { table: [{ from: 5, count: 1 }, { from: 8, count: 2 }, { from: 12, count: 3 }, { from: 16, count: 4 }, { from: 20, count: 5 }] },
      firstNight: 20,
      otherNight: 20,
      firstNightLines: [
        say('Mafia, open your eyes, and look at each other.'),
        say('Mafia, choose someone to kill tonight.'),
        act('If there is a Godfather, they have the final say.'),
        say('Mafia, close your eyes.'),
      ],
      otherNightLines: [
        say('Mafia, open your eyes.'),
        say('Mafia, choose someone to kill tonight.'),
        act('If there is a Godfather, they have the final say.'),
        say('Mafia, close your eyes.'),
      ],
    },
    {
      id: 'godfather',
      name: 'Godfather',
      teamId: 'mafia',
      ability: "The head of the Mafia: you wake with them and have the final say on the kill. To the Detective, you always show up innocent.",
      appearsGood: true,
      wakesWith: 'mafioso',
    },
    {
      id: 'roleblocker',
      name: 'Roleblocker',
      teamId: 'mafia',
      wakesWith: 'mafioso',
      ability: "Mafia. Each night, before the others act, point at a player: tonight their ability doesn't work (a blocked Detective learns nothing, a blocked Doctor saves nobody). You also wake with the Mafia.",
      reminders: ['Blocked'],
      nightTargets: 1,
      notSelf: true,
      targetToken: { label: 'Blocked', until: 'dawn' },
      firstNight: 10,
      otherNight: 10,
      firstNightLines: [say('Roleblocker, open your eyes.'), say('Roleblocker, point at someone to block tonight.'), say('Roleblocker, close your eyes.'), sameEveryNight],
      otherNightLines: [say('Roleblocker, open your eyes.'), say('Roleblocker, point at someone to block tonight.'), say('Roleblocker, close your eyes.'), sameEveryNight],
    },
    {
      id: 'framer',
      name: 'Framer',
      teamId: 'mafia',
      wakesWith: 'mafioso',
      ability: 'Mafia. Each night, point at a player: if the Detective investigates them tonight, they show up as Mafia. You also wake with the Mafia.',
      reminders: ['Framed'],
      nightTargets: 1,
      targetToken: { label: 'Framed', until: 'dawn' },
      firstNight: 25,
      otherNight: 25,
      firstNightLines: [say('Framer, open your eyes.'), say('Framer, point at someone to frame tonight.'), say('Framer, close your eyes.'), sameEveryNight],
      otherNightLines: [say('Framer, open your eyes.'), say('Framer, point at someone to frame tonight.'), say('Framer, close your eyes.'), sameEveryNight],
    },
    {
      id: 'jester',
      name: 'Jester',
      teamId: 'neutral',
      ability: 'You are on nobody\'s side. You win alone if the Town lynches you. If you are killed at night, you simply lose.',
      setupCount: { optional: true, table: [{ from: 7, count: 1 }] },
    },
  ],
}

/** The built-in scripts: the storyteller editions (when this copy has them), Werewolf and Mafia. */
export const scripts: Script[] = [...officialScripts, werewolfScript, mafiaScript]

export function getScript(id: string): Script {
  return scripts.find((s) => s.id === id) ?? scripts[0]
}