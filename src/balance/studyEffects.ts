// Measured in the lab by npm run lab:study (each script's character effects, in points of 0…1):
// chaos, wrong information, beginner-friendliness and good's win chance. The setup advisor uses them.
// Generated: edit by running the study again.
export interface StudyEffect {
  chaos: number
  wrongInfo: number
  beginner: number
  goodWin: number
}
export const STUDY_EFFECTS: Record<string, { base: Record<number, number>; effects: Record<string, StudyEffect> }> = /* data */{
 "werewolf": {
  "base": {
   "7": 0.586,
   "8": 0.668,
   "9": 0.683,
   "10": 0.775,
   "11": 0.793,
   "12": 0.569,
   "13": 0.65,
   "14": 0.618,
   "15": 0.675
  },
  "effects": {
   "mason": {
    "chaos": 0.013,
    "wrongInfo": 0,
    "beginner": 0.002,
    "goodWin": 0.109
   },
   "bodyguard": {
    "chaos": 0.092,
    "wrongInfo": 0,
    "beginner": -0.098,
    "goodWin": 0.1
   },
   "villager": {
    "chaos": -0.143,
    "wrongInfo": 0,
    "beginner": 0.118,
    "goodWin": -0.213
   },
   "witch": {
    "chaos": 0.173,
    "wrongInfo": 0,
    "beginner": -0.17,
    "goodWin": 0.096
   },
   "hunter": {
    "chaos": 0.133,
    "wrongInfo": 0,
    "beginner": -0.12,
    "goodWin": 0.105
   }
  }
 },
 "mafia": {
  "base": {
   "7": 0.208,
   "8": 0.267,
   "9": 0.281,
   "10": 0.171,
   "11": 0.172,
   "12": 0.21,
   "13": 0.214,
   "14": 0.153,
   "15": 0.121
  },
  "effects": {
   "godfather": {
    "chaos": 0.082,
    "wrongInfo": 0.136,
    "beginner": -0.122,
    "goodWin": -0.054
   },
   "mafioso": {
    "chaos": -0.222,
    "wrongInfo": -0.134,
    "beginner": 0.24,
    "goodWin": 0.055
   },
   "vigilante": {
    "chaos": 0.026,
    "wrongInfo": 0.011,
    "beginner": -0.022,
    "goodWin": 0.006
   },
   "roleblocker": {
    "chaos": 0.091,
    "wrongInfo": -0.031,
    "beginner": -0.073,
    "goodWin": -0.022
   },
   "framer": {
    "chaos": 0.209,
    "wrongInfo": 0.132,
    "beginner": -0.196,
    "goodWin": -0.021
   },
   "jester": {
    "chaos": -0.015,
    "wrongInfo": 0,
    "beginner": -0.059,
    "goodWin": -0.076
   }
  }
 }
}/* data */
