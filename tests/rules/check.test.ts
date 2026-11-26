import { describe, expect, it } from 'vitest'
import BAD from '../../src/rules/bad-programs.json'
import { checkProgram } from '../../src/rules/check'

// The app's checker agrees with the Python one (ml/tests/test_language.py runs the same file).

describe('checking a program against the blocks', () => {
  it('rejects every broken program in bad-programs.json', () => {
    const missed = Object.entries(BAD.programs).filter(([, program]) => checkProgram(program).length === 0).map(([name]) => name)
    expect(missed).toEqual([])
  })
})
