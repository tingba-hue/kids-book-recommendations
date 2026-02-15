const STORAGE_KEY = 'kidsBookPreferences'

export function getStoredPreferences() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { likedBooks: [], dislikedBooks: [] }
    const data = JSON.parse(raw)
    return {
      likedBooks: Array.isArray(data.likedBooks) ? data.likedBooks : [],
      dislikedBooks: Array.isArray(data.dislikedBooks) ? data.dislikedBooks : [],
    }
  } catch {
    return { likedBooks: [], dislikedBooks: [] }
  }
}

export function saveLikedBook(book) {
  const prefs = getStoredPreferences()
  const entry = {
    title: book.title || '',
    author: book.author || '',
    genres: Array.isArray(book.categories) ? book.categories : [],
    ageRange: book.age || null,
  }
  if (prefs.likedBooks.some((b) => b.title === entry.title && b.author === entry.author)) return
  prefs.likedBooks.push(entry)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch (e) {
    console.warn('Could not save liked book', e)
  }
}

export function saveDislikedBook(book) {
  const prefs = getStoredPreferences()
  const entry = {
    title: book.title || '',
    author: book.author || '',
    genres: Array.isArray(book.categories) ? book.categories : [],
    ageRange: book.age || null,
  }
  if (prefs.dislikedBooks.some((b) => b.title === entry.title && b.author === entry.author)) return
  prefs.dislikedBooks.push(entry)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch (e) {
    console.warn('Could not save disliked book', e)
  }
}

export function resetPreferences() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ likedBooks: [], dislikedBooks: [] }))
  } catch (e) {
    console.warn('Could not reset preferences', e)
  }
}

function normalize(str) {
  return (str || '').toLowerCase().trim()
}

function authorMatches(author, entryAuthor) {
  if (!author || !entryAuthor) return false
  const a = normalize(author)
  const b = normalize(entryAuthor)
  return a === b || a.includes(b) || b.includes(a)
}

function genreOverlap(bookCategories, entryGenres) {
  if (!entryGenres || entryGenres.length === 0) return 0
  const cats = (bookCategories || []).map(normalize)
  const genres = entryGenres.map(normalize)
  return genres.filter((g) => cats.some((c) => c.includes(g) || g.includes(c))).length
}

/**
 * Score a book: positive = matches liked preferences, negative = matches disliked.
 */
function scoreBook(book, likedBooks, dislikedBooks) {
  let score = 0
  const bookCats = book.categories || []
  const bookAuthor = book.author || ''
  const bookAge = book.age || ''

  for (const entry of likedBooks) {
    if (authorMatches(bookAuthor, entry.author)) score += 3
    const overlap = genreOverlap(bookCats, entry.genres)
    if (overlap > 0) score += overlap
    if (entry.ageRange && bookAge && normalize(bookAge).includes(normalize(entry.ageRange))) score += 1
  }

  for (const entry of dislikedBooks) {
    if (authorMatches(bookAuthor, entry.author)) score -= 10
    const overlap = genreOverlap(bookCats, entry.genres)
    if (overlap > 0) score -= overlap * 2
    if (entry.ageRange && bookAge && normalize(bookAge).includes(normalize(entry.ageRange))) score -= 2
  }

  return score
}

/**
 * Sort and filter results: boost liked matches, move disliked matches to the end.
 */
export function applyPreferencesToResults(books, likedBooks, dislikedBooks) {
  if (!Array.isArray(books) || books.length === 0) return books
  if (likedBooks.length === 0 && dislikedBooks.length === 0) return books

  return [...books].sort((a, b) => {
    const scoreA = scoreBook(a, likedBooks, dislikedBooks)
    const scoreB = scoreBook(b, likedBooks, dislikedBooks)
    return scoreB - scoreA
  })
}
