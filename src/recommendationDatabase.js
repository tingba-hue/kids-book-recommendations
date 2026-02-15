/**
 * Personal recommendation database — SUPPLEMENTARY layer.
 * Google Books API = primary data. This file = tags, notes, and extra picks.
 * Add entries to RECOMMENDATION_RULES to highlight books or add curated picks.
 */

export const RECOMMENDATION_RULES = [
  {
    triggers: ['Keeper of the Lost Cities', 'Keeper of the Lost Cities series', 'Shannon Messenger'],
    recommendations: [
      { title: 'The Land of Stories', author: 'Chris Colfer', series: 'The Land of Stories' },
      { title: 'Story Thieves', author: 'James Riley', series: 'Story Thieves' },
      { title: 'Wings of Fire', author: 'Tui T. Sutherland', series: 'Wings of Fire' },
      { title: 'The School for Good and Evil', author: 'Soman Chainani', series: 'The School for Good and Evil' },
    ],
  },
  {
    triggers: ['Percy Jackson', 'Percy Jackson series', 'Rick Riordan'],
    recommendations: [
      { title: 'The Heroes of Olympus', author: 'Rick Riordan', series: 'Heroes of Olympus' },
      { title: 'The Kane Chronicles', author: 'Rick Riordan', series: 'Kane Chronicles' },
      { title: 'Omen of the Stars', author: 'Erin Hunter', series: 'Warriors' },
      { title: 'Pegasus: The Flame of Olympus', author: 'Kate O\'Hearn', series: 'Pegasus' },
    ],
  },
  {
    triggers: ['Spy School', 'Stuart Gibbs'],
    recommendations: [
      { title: 'Spy School', author: 'Stuart Gibbs', series: 'Spy School' },
      { title: 'Spy School Blackout', author: 'Stuart Gibbs', series: 'Spy School' },
      { title: 'FunJungle', author: 'Stuart Gibbs', series: 'FunJungle' },
      { title: 'Moon Base Alpha', author: 'Stuart Gibbs', series: 'Moon Base Alpha' },
    ],
  },
]

function normalize(s) {
  return (s || '').trim().toLowerCase()
}

/** Build a key for matching book to our list (title + author normalized). */
function bookKey(book) {
  const t = normalize(book.title || '')
  const a = normalize(book.author || '')
  return `${t}|${a}`
}

/** Set of all recommended title|author keys across all rules. */
function getAllRecommendedKeys() {
  const keys = new Set()
  for (const rule of RECOMMENDATION_RULES) {
    for (const rec of rule.recommendations) {
      keys.add(bookKey(rec))
    }
  }
  return keys
}

/** Loose match: same key or one contains the other (handles "Spy School" vs "Spy School Blackout"). */
function keysMatch(k1, k2) {
  if (k1 === k2) return true
  const [t1, a1] = k1.split('|')
  const [t2, a2] = k2.split('|')
  if (a1 !== a2) return false
  return t1.includes(t2) || t2.includes(t1)
}

/**
 * Check if a book is in our personal recommendation list (for "Our pick" badge).
 * @param {Object} book - { title, author }
 * @returns {boolean}
 */
export function isBookRecommendedByUs(book) {
  if (!book || (!book.title && !book.author)) return false
  const key = bookKey(book)
  for (const k of getAllRecommendedKeys()) {
    if (keysMatch(k, key)) return true
  }
  return false
}

/**
 * Get our curated recommendations for user input (supplementary list).
 * Used to add extra picks and "Our pick" tags; not the primary source.
 */
export function getSimilarBooks(userInput) {
  const input = normalize(userInput)
  if (!input) return null

  for (const rule of RECOMMENDATION_RULES) {
    for (const trigger of rule.triggers) {
      const t = normalize(trigger)
      if (t && (input.includes(t) || t.includes(input))) {
        return {
          matchedTrigger: trigger,
          recommendations: rule.recommendations,
        }
      }
    }
  }
  return null
}
