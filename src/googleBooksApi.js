/**
 * Google Books API integration for real book data (covers, descriptions, authors, dates).
 *
 * HOW TO GET A GOOGLE BOOKS API KEY:
 * 1. Go to https://console.cloud.google.com/
 * 2. Create a project (or select one) and enable "Books API":
 *    - APIs & Services → Library → search "Books API" → Enable
 * 3. Create credentials: APIs & Services → Credentials → Create Credentials → API Key
 * 4. (Optional) Restrict the key to "Books API" and/or HTTP referrers for production
 *
 * WHERE TO PUT THE API KEY:
 * Option A: In this file — set GOOGLE_BOOKS_API_KEY below (replace the empty string).
 * Option B: In .env (recommended so the key is not committed to git):
 *   - Create a file named .env in the project root (same folder as package.json)
 *   - Add:  REACT_APP_GOOGLE_BOOKS_API_KEY=your_actual_key_here
 *   - Restart the dev server (npm run dev) after changing .env
 * The code checks process.env.REACT_APP_GOOGLE_BOOKS_API_KEY first, then the constant below.
 *
 * WITHOUT AN API KEY: The Google Books API allows a limited number of requests without a key.
 * The app will work without one; add a key for higher rate limits and production use.
 */

const API_KEY = 'AIzaSyCG3YDZg-2YYuJbmLAKLuiDLAF5ZkuGPxw'
const BASE_URL = 'https://www.googleapis.com/books/v1/volumes'

export function getApiKey() {
  return API_KEY
}

function buildUrl(params) {
  const url = new URL(BASE_URL)
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== '') url.searchParams.set(k, v)
  })
  const key = getApiKey()
  if (key) url.searchParams.set('key', key)
  return url.toString()
}

/**
 * Extract age recommendation from volumeInfo. Always returns clear "Ages X-Y" or "Ages X+" format.
 * Prefers specific ranges from metadata/description; maps generic categories (Juvenile, Young Adult, etc.) to age ranges.
 * @param {Object} v - volumeInfo from API
 * @returns {string|null} e.g. "Ages 8-12", "Ages 10+", "Ages 12-18", or null
 */
function getAgeFromVolumeInfo(v) {
  if (!v) return null
  const title = (v.title || '').toLowerCase()
  const cats = (v.categories || []).map((c) => (c || '').toLowerCase())
  const desc = (v.description || '').toLowerCase()
  const hasCategory = (sub) => cats.some((c) => c.includes(sub))

  // 1) Harry Potter specifically
  if (/harry\s*potter/.test(title)) return 'Ages 9-12'

  // 2) Specific age ranges in categories (use as-is in "Ages X-Y" / "Ages X+" format)
  if (hasCategory('ages 8-12') || hasCategory('age 8-12')) return 'Ages 8-12'
  if (hasCategory('ages 9-12') || hasCategory('age 9-12')) return 'Ages 9-12'
  if (hasCategory('ages 10-12') || hasCategory('age 10-12')) return 'Ages 10-12'
  if (hasCategory('ages 7-') || hasCategory('7-9') || hasCategory('ages 7-9')) return 'Ages 7-9'
  if (hasCategory('ages 12') || hasCategory('12 and up')) return 'Ages 12+'
  if (hasCategory('ages 10') || hasCategory('10+')) return 'Ages 10+'

  // 3) Specific age ranges in description
  const ageRangeInDesc = desc.match(/ages?\s*(\d+)\s*[-–]\s*(\d+)/i) || desc.match(/(\d+)\s*[-–]\s*(\d+)\s*years?/i)
  if (ageRangeInDesc) return `Ages ${ageRangeInDesc[1]}-${ageRangeInDesc[2]}`
  const agePlusInDesc = desc.match(/ages?\s*(\d+)\s*\+/i) || desc.match(/(\d+)\+\s*(?:years?|and up)/i)
  if (agePlusInDesc) return `Ages ${agePlusInDesc[1]}+`
  const forReadersMatch = desc.match(/for\s*(?:readers?|kids?|children)\s*(\d+)\s*[-–]\s*(\d+)/i)
  if (forReadersMatch) return `Ages ${forReadersMatch[1]}-${forReadersMatch[2]}`

  // 4) Map generic categories to age ranges (never show "Juvenile", "Young Adult" raw)
  if (hasCategory('juvenile')) return 'Ages 8-12'
  if (hasCategory('young adult') || hasCategory('ya ')) return 'Ages 12-18'
  if (hasCategory("children's") || hasCategory('childrens')) return 'Ages 5-8'
  if (hasCategory('middle grade')) return 'Ages 8-12'
  if (hasCategory('teen') || hasCategory('teens')) return 'Ages 12-18'

  if (/middle\s*grade/.test(desc)) return 'Ages 8-12'
  if (/young\s*adult/.test(desc)) return 'Ages 12-18'
  if (/juvenile/.test(desc)) return 'Ages 8-12'
  if (/children'?s\s|for\s*children/.test(desc)) return 'Ages 5-8'

  return null
}

/**
 * Normalize a Google Books volume item to our app's book shape.
 * @param {Object} item - volumes list item from API
 * @returns {Object} { id, title, author, description, publishedDate, thumbnail, previewLink, sample, age, categories }
 */
export function volumeToBook(item) {
  if (!item || !item.volumeInfo) return null
  const v = item.volumeInfo
  const authors = v.authors && v.authors.length ? v.authors : ['Unknown']
  const author = Array.isArray(authors) ? authors.join(', ') : authors
  const age = getAgeFromVolumeInfo(v)
  const categories = Array.isArray(v.categories) ? [...v.categories] : []
  return {
    id: item.id,
    title: v.title || 'Untitled',
    author,
    description: v.description || '',
    publishedDate: v.publishedDate || null,
    thumbnail: (v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || null,
    previewLink: v.previewLink || null,
    sample: null,
    age,
    categories,
  }
}


/** Categories that are NOT age-appropriate — exclude. */
const EXCLUDED_CATEGORIES = ['erotica', 'adult romance', 'adult fiction', 'literary criticism']

/** Categories that ARE age-appropriate — keep if book has one of these OR has no categories. */
const ALLOWED_CATEGORIES = [
  'juvenile',
  'children',
  'young adult',
  'fiction',
  'fantasy',
  'adventure',
  'mystery',
  'science fiction',
]

/** Title phrases that mean not for kids — exclude. */
const EXCLUDED_TITLE_PHRASES = ['adult', 'erotic', 'mature audiences']

const MIN_YEAR = 1980

function isEnglish(item) {
  const lang = (item?.volumeInfo?.language || '').toLowerCase().trim()
  if (!lang) return true
  return lang === 'en' || lang === 'eng' || lang.startsWith('en-')
}

function publishedYear(item) {
  const pub = item?.volumeInfo?.publishedDate || ''
  const year = parseInt(pub.substring(0, 4), 10)
  return Number.isNaN(year) ? null : year
}

function isAgeAppropriate(item) {
  const v = item?.volumeInfo
  if (!v) return false

  if (!isEnglish(item)) return false

  const maturity = (v.maturityRating || '').toUpperCase()
  if (maturity === 'MATURE') return false

  const cats = (v.categories || []).map((c) => (c || '').toLowerCase())
  if (EXCLUDED_CATEGORIES.some((bad) => cats.some((c) => c.includes(bad)))) return false

  const title = (v.title || '').toLowerCase()
  if (EXCLUDED_TITLE_PHRASES.some((phrase) => title.includes(phrase))) return false

  const year = publishedYear(item)
  if (year !== null && year < MIN_YEAR) return false

  if (cats.length > 0 && !ALLOWED_CATEGORIES.some((good) => cats.some((c) => c.includes(good)))) return false

  return true
}

/**
 * Filter raw API items: keep English, age-appropriate; allow no categories.
 */
export function filterAgeAppropriate(items) {
  if (!Array.isArray(items)) return []
  return items.filter(isAgeAppropriate)
}

/**
 * Build volumes URL: q=SEARCH_TERM&langRestrict=en&printType=books&maxResults=40
 */
export function buildVolumesUrl(query, options = {}) {
  const { maxResults = 40, startIndex = 0 } = options
  const term = (query || '').trim() || 'kids books'
  const params = new URLSearchParams({
    q: term,
    langRestrict: 'en',
    printType: 'books',
    maxResults: String(Math.min(40, Math.max(1, maxResults))),
    startIndex: String(Math.max(0, startIndex)),
  })
  const key = getApiKey()
  if (key) params.set('key', key)
  return `${BASE_URL}?${params.toString()}`
}

/**
 * Search Google Books: q=SEARCH_TERM&langRestrict=en&printType=books, then filter.
 */
export async function searchBooks(query, options = {}) {
  const url = buildVolumesUrl(query, options)
  try {
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const items = data.items || []
    const filtered = filterAgeAppropriate(items)
    return filtered.map(volumeToBook).filter(Boolean)
  } catch (e) {
    console.warn('Google Books API search error:', e)
    return []
  }
}

/**
 * Search Google Books by author (e.g. "Stuart Gibbs" → Spy School, Moon Base Alpha, etc.).
 * @param {string} author - Author name
 * @param {number} maxResults - Max books to return (default 15)
 * @param {number} startIndex - Pagination offset (default 0)
 * @returns {Promise<Array>} Normalized book objects.
 */
export async function searchBooksByAuthor(author, maxResults = 15, startIndex = 0) {
  const q = (author || '').trim()
  if (!q) return []
  const url = buildUrl({
    q: `inauthor:${encodeURIComponent(q)}`,
    maxResults: Math.min(40, Math.max(1, maxResults)),
    startIndex: Math.max(0, startIndex),
    printType: 'books',
    orderBy: 'newest',
    langRestrict: 'en',
  })
  try {
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const items = data.items || []
    return items.map(volumeToBook).filter(Boolean)
  } catch (e) {
    console.warn('Google Books API author search error:', e)
    return []
  }
}
