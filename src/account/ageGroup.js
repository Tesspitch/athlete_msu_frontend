function parseDateParts(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

export function calculateAge(birthday, referenceDate, rule = 'YEAR_DIFF') {
  const birth = parseDateParts(birthday)
  const fallback = new Date().toISOString().slice(0, 10)
  const ref = parseDateParts(referenceDate || fallback) || parseDateParts(fallback)
  if (!birth || !ref) return null
  let age = ref.year - birth.year
  if (rule === 'EXACT_DATE') {
    if (ref.month < birth.month || (ref.month === birth.month && ref.day < birth.day)) {
      age -= 1
    }
  }
  return age < 0 ? null : age
}

export function matchAgeGroup(ageGroups, genderId, age) {
  if (!Array.isArray(ageGroups) || !ageGroups.length || age === null || !Number.isFinite(age)) {
    return null
  }
  const targetGender = genderId == null || genderId === '' ? null : String(genderId)
  const fits = (g) =>
    (g.minAge == null || g.minAge === '' || age >= Number(g.minAge)) &&
    (g.maxAge == null || g.maxAge === '' || age <= Number(g.maxAge))

  if (targetGender !== null) {
    const genderMatch = ageGroups.find(
      (g) => g.genderId != null && g.genderId !== '' && String(g.genderId) === targetGender && fits(g),
    )
    if (genderMatch) return genderMatch
  }
  return (
    ageGroups.find(
      (g) => (g.genderId == null || g.genderId === '') && fits(g),
    ) ?? null
  )
}
