import { describe, expect, it } from 'vitest'
import {
  buildMineIdentityIndex,
  contactIdentityKey,
  isKnownContact,
  normalizeCompany,
  normalizeLinkedinUrl,
  normalizeName,
} from './normalize'
import { makeContact } from './fixtures'

describe('normalizeName', () => {
  it('lowercases', () => {
    expect(normalizeName('JOHN DOE')).toBe('john doe')
  })

  it('strips accents/diacritics', () => {
    expect(normalizeName('José García')).toBe('jose garcia')
  })

  it('strips middle initials, with or without a trailing period', () => {
    expect(normalizeName('John Q Public')).toBe('john public')
    expect(normalizeName('John Q. Public')).toBe('john public')
    expect(normalizeName('Mary J K Smith')).toBe('mary smith')
  })

  it('does not strip a single-letter first or last name (only interior tokens are "middle")', () => {
    expect(normalizeName('Person A')).toBe('person a')
    expect(normalizeName('Person B')).toBe('person b')
    expect(normalizeName('X Corp Contact')).toBe('x corp contact')
  })

  it('strips emoji and other symbols', () => {
    expect(normalizeName('John 🚀 Doe 👍')).toBe('john doe')
  })

  it('strips honorific prefixes', () => {
    expect(normalizeName('Dr. Jane Public')).toBe('jane public')
    expect(normalizeName('Prof Alan Turing')).toBe('alan turing')
  })

  it('strips honorific/credential suffixes', () => {
    expect(normalizeName('Jane Public Jr.')).toBe('jane public')
    expect(normalizeName('John Smith III')).toBe('john smith')
  })

  it('strips a trailing credential list after a comma', () => {
    expect(normalizeName('Jane Doe, MBA')).toBe('jane doe')
    expect(normalizeName('Jane Doe, PhD, CFA')).toBe('jane doe')
  })

  it('strips parenthetical asides like pronouns', () => {
    expect(normalizeName('Jamie Lee (They/Them)')).toBe('jamie lee')
  })

  it('preserves legitimate hyphenated and apostrophe names', () => {
    expect(normalizeName("O'Brien")).toBe("o'brien")
    expect(normalizeName('Jean-Luc Picard')).toBe('jean-luc picard')
  })

  it('collapses combinations of the above to the same identity', () => {
    expect(normalizeName('Dr. Jane Q. Public, MBA 👍')).toBe(normalizeName('jane public'))
  })

  it('is empty for empty/undefined/null input', () => {
    expect(normalizeName('')).toBe('')
    expect(normalizeName(undefined)).toBe('')
    expect(normalizeName(null)).toBe('')
  })

  it('collapses extra internal whitespace', () => {
    expect(normalizeName('John    Doe')).toBe('john doe')
  })
})

describe('normalizeCompany', () => {
  it('lowercases and strips punctuation', () => {
    expect(normalizeCompany('Acme, Inc.')).toBe('acme')
  })

  it('strips Inc/LLC/Ltd/Corp and their long forms', () => {
    expect(normalizeCompany('Foo LLC')).toBe('foo')
    expect(normalizeCompany('Bar Corp')).toBe('bar')
    expect(normalizeCompany('Baz Ltd.')).toBe('baz')
    expect(normalizeCompany('Quux Incorporated')).toBe('quux')
    expect(normalizeCompany('Widgets Limited')).toBe('widgets')
    expect(normalizeCompany('Gadgets Corporation')).toBe('gadgets')
  })

  it('strips remaining punctuation like ampersands', () => {
    expect(normalizeCompany('Foo & Bar, LLC')).toBe('foo bar')
  })

  it('does not strip words that are not legal suffixes', () => {
    expect(normalizeCompany('Walnut AI, Inc.')).toBe('walnut ai')
  })

  it('strips accents', () => {
    expect(normalizeCompany('Café Corp')).toBe('cafe')
  })

  it('is empty for empty/undefined/null input', () => {
    expect(normalizeCompany('')).toBe('')
    expect(normalizeCompany(undefined)).toBe('')
    expect(normalizeCompany(null)).toBe('')
  })
})

describe('normalizeLinkedinUrl', () => {
  it('strips scheme and www', () => {
    expect(normalizeLinkedinUrl('https://www.linkedin.com/in/johndoe/')).toBe('linkedin.com/in/johndoe')
    expect(normalizeLinkedinUrl('http://linkedin.com/in/johndoe')).toBe('linkedin.com/in/johndoe')
  })

  it('strips trailing slash', () => {
    expect(normalizeLinkedinUrl('linkedin.com/in/johndoe/')).toBe('linkedin.com/in/johndoe')
  })

  it('strips query params and hash fragments', () => {
    expect(normalizeLinkedinUrl('https://www.linkedin.com/in/johndoe/?trk=abc')).toBe('linkedin.com/in/johndoe')
    expect(normalizeLinkedinUrl('https://www.linkedin.com/in/johndoe#experience')).toBe('linkedin.com/in/johndoe')
  })

  it('is case-insensitive', () => {
    expect(normalizeLinkedinUrl('HTTPS://WWW.LINKEDIN.COM/in/JohnDoe')).toBe('linkedin.com/in/johndoe')
  })

  it('collapses all of the above to the same key', () => {
    const a = normalizeLinkedinUrl('https://www.linkedin.com/in/johndoe/?trk=abc')
    const b = normalizeLinkedinUrl('linkedin.com/in/johndoe')
    expect(a).toBe(b)
  })

  it('is empty for empty/undefined/null input', () => {
    expect(normalizeLinkedinUrl('')).toBe('')
    expect(normalizeLinkedinUrl(undefined)).toBe('')
    expect(normalizeLinkedinUrl(null)).toBe('')
  })
})

describe('contactIdentityKey', () => {
  it('prefers the normalized linkedinUrl when present', () => {
    const contact = makeContact({ fullName: 'Jane Doe', linkedinUrl: 'https://www.linkedin.com/in/janedoe/' })
    expect(contactIdentityKey(contact)).toBe('li:linkedin.com/in/janedoe')
  })

  it('falls back to normalized fullName+company when there is no linkedinUrl', () => {
    const contact = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc.', linkedinUrl: '' })
    expect(contactIdentityKey(contact)).toBe('nc:jane doe|acme')
  })

  it('treats two differently-formatted URLs for the same profile as the same key', () => {
    const a = makeContact({ linkedinUrl: 'https://www.linkedin.com/in/janedoe/?trk=x' })
    const b = makeContact({ linkedinUrl: 'linkedin.com/in/janedoe' })
    expect(contactIdentityKey(a)).toBe(contactIdentityKey(b))
  })

  it('does not collapse two different same-name people with a blank company from different owners to the same key', () => {
    const a = makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '', owner: 'Alice' })
    const b = makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '', owner: 'Carol' })
    expect(contactIdentityKey(a)).not.toBe(contactIdentityKey(b))
  })
})

describe('buildMineIdentityIndex / isKnownContact', () => {
  it('matches by normalized linkedinUrl', () => {
    const mine = [makeContact({ fullName: 'Jane Doe', linkedinUrl: 'https://linkedin.com/in/janedoe' })]
    const index = buildMineIdentityIndex(mine)
    const candidate = makeContact({ fullName: 'Someone Else', linkedinUrl: 'linkedin.com/in/janedoe/' })
    expect(isKnownContact(candidate, index)).toBe(true)
  })

  it('matches by normalized fullName+company when linkedinUrl is absent on either side', () => {
    const mine = [makeContact({ fullName: 'Dr. Jane Q. Public', company: 'Acme, Inc.', linkedinUrl: '' })]
    const index = buildMineIdentityIndex(mine)
    const candidate = makeContact({ fullName: 'jane public', company: 'Acme LLC', linkedinUrl: '' })
    expect(isKnownContact(candidate, index)).toBe(true)
  })

  it('does not match a genuinely different person', () => {
    const mine = [makeContact({ fullName: 'Jane Doe', company: 'Acme', linkedinUrl: '' })]
    const index = buildMineIdentityIndex(mine)
    const candidate = makeContact({ fullName: 'John Smith', company: 'Globex', linkedinUrl: '' })
    expect(isKnownContact(candidate, index)).toBe(false)
  })

  it('matches by linkedinUrl even when the fullName+company differs (e.g. a stale export)', () => {
    const mine = [makeContact({ fullName: 'Jane Doe', company: 'Acme', linkedinUrl: 'linkedin.com/in/janedoe' })]
    const index = buildMineIdentityIndex(mine)
    const candidate = makeContact({
      fullName: 'Jane D.',
      company: 'Globex (new job)',
      linkedinUrl: 'https://www.linkedin.com/in/janedoe/',
    })
    expect(isKnownContact(candidate, index)).toBe(true)
  })

  it('is false for a candidate with no usable name and no linkedinUrl', () => {
    const index = buildMineIdentityIndex([makeContact({ fullName: 'Jane Doe' })])
    const candidate = makeContact({ fullName: '', linkedinUrl: '' })
    expect(isKnownContact(candidate, index)).toBe(false)
  })

  it('does NOT match two different real people who share a name but both have a blank company', () => {
    // Real-world case: LinkedIn CSV exports frequently have an empty
    // Company field. Without a non-blank-company guard, "John Smith|" from
    // two unrelated people collides on the same identity key.
    const mine = [makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '' })]
    const index = buildMineIdentityIndex(mine)
    const candidate = makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '', owner: 'Alice' })
    expect(isKnownContact(candidate, index)).toBe(false)
  })
})
