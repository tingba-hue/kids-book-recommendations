import { useState, useEffect } from 'react'
import { searchBooks, searchBooksByAuthor, volumeToBook as volumeToBookFromApi, buildVolumesUrl, filterAgeAppropriate } from './googleBooksApi'
import { isBookRecommendedByUs } from './recommendationDatabase'
import { getStoredPreferences, saveLikedBook, saveDislikedBook, resetPreferences, applyPreferencesToResults } from './preferences'
import './App.css'

function getAmazonSearchUrl(title, author) {
  const query = encodeURIComponent(`${title} ${author}`)
  return `https://www.amazon.com/s?k=${query}`
}

const LIBBY_URL = 'https://libbyapp.com/'

function App() {
  const [view, setView] = useState('recommendations')
  const [favoriteBook, setFavoriteBook] = useState('')
  const [favoriteAuthor, setFavoriteAuthor] = useState('')
  const [recommendations, setRecommendations] = useState(null)
  const [recommendationsQuery, setRecommendationsQuery] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [recommendationsLoading, setRecommendationsLoading] = useState(false)
  const [likedIds, setLikedIds] = useState([])
  const [dislikedIds, setDislikedIds] = useState([])
  const [readIds, setReadIds] = useState([])
  const [wantToReadList, setWantToReadList] = useState([])
  const [feedbackByBook, setFeedbackByBook] = useState({})
  const [previewBook, setPreviewBook] = useState(null)
  const [moreFromSeries, setMoreFromSeries] = useState([])
  const [moreByAuthor, setMoreByAuthor] = useState([])
  const [moreFromSeriesLoading, setMoreFromSeriesLoading] = useState(false)
  const [moreByAuthorLoading, setMoreByAuthorLoading] = useState(false)
  const [authorSeriesInput, setAuthorSeriesInput] = useState('')
  const [authorSeriesSeriesBooks, setAuthorSeriesSeriesBooks] = useState([])
  const [authorSeriesAuthorBooks, setAuthorSeriesAuthorBooks] = useState([])
  const [authorSeriesQuery, setAuthorSeriesQuery] = useState('')
  const [authorSeriesAuthorName, setAuthorSeriesAuthorName] = useState('')
  const [authorSeriesLoading, setAuthorSeriesLoading] = useState(false)
  const [authorSeriesSearched, setAuthorSeriesSearched] = useState(false)
  const [authorSeriesSeriesLoadingMore, setAuthorSeriesSeriesLoadingMore] = useState(false)
  const [authorSeriesAuthorLoadingMore, setAuthorSeriesAuthorLoadingMore] = useState(false)

  const AUTHOR_SERIES_PAGE_SIZE = 15
  const LOAD_MORE_SIZE = 20

  const [preferences, setPreferences] = useState({ likedBooks: [], dislikedBooks: [] })
  const [showAgeWarning, setShowAgeWarning] = useState(false)

  useEffect(() => {
    setPreferences(getStoredPreferences())
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    const terms = [favoriteBook, favoriteAuthor].filter(Boolean).join(' ').trim()
    const searchTerm = terms || 'kids middle grade books'
    console.log('Search button clicked for:', searchTerm)

    setRecommendationsLoading(true)
    setHasSearched(true)
    setRecommendationsQuery(searchTerm)

    const url = buildVolumesUrl(searchTerm, { maxResults: 40 })

    try {
      const res = await fetch(url)
      const data = await res.json()
      console.log('API response:', data)

      if (!res.ok) {
        throw new Error(data.error?.message || `HTTP ${res.status}`)
      }
      const rawItems = data.items || []
      const filteredItems = filterAgeAppropriate(rawItems)
      const useFiltered = filteredItems.length > 0
      const itemsToUse = useFiltered ? filteredItems : rawItems
      setShowAgeWarning(!useFiltered && rawItems.length > 0)
      const apiBooks = itemsToUse.map(volumeToBookFromApi).filter(Boolean)
      const prefs = getStoredPreferences()
      const sorted = applyPreferencesToResults(apiBooks, prefs.likedBooks, prefs.dislikedBooks)
      setRecommendations(sorted)
      if (apiBooks.length > 0) {
        setMoreFromSeries([])
        setMoreByAuthor([])
        const seriesQuery = searchTerm
        const authorForSection = favoriteAuthor.trim() || apiBooks[0]?.author
        if (seriesQuery) {
          setMoreFromSeriesLoading(true)
          searchBooks(seriesQuery, { maxResults: 20 })
            .then((seriesBooks) => {
              const mainIds = new Set(apiBooks.map((b) => b.id))
              const sorted = [...seriesBooks].sort((a, b) => {
                const da = (a.publishedDate || '').replace(/-/g, '')
                const db = (b.publishedDate || '').replace(/-/g, '')
                return (db || '').localeCompare(da || '')
              })
              const deduped = sorted.filter((b) => !mainIds.has(b.id))
              setMoreFromSeries(deduped.length > 0 ? deduped : sorted.slice(0, 20))
            })
            .catch(() => setMoreFromSeries([]))
            .finally(() => setMoreFromSeriesLoading(false))
        }
        if (authorForSection) {
          setMoreByAuthorLoading(true)
          searchBooksByAuthor(authorForSection, 15)
            .then((authorBooks) => {
              const mainIds = new Set(apiBooks.map((b) => b.id))
              const other = authorBooks.filter((b) => !mainIds.has(b.id))
              setMoreByAuthor(other.slice(0, 15))
            })
            .catch(() => setMoreByAuthor([]))
            .finally(() => setMoreByAuthorLoading(false))
        }
      }
    } catch (err) {
      console.warn('Google Books API error:', err)
      setRecommendations([])
      setMoreFromSeries([])
      setMoreByAuthor([])
    } finally {
      setRecommendationsLoading(false)
    }
  }

  async function handleShowMore() {
    const current = recommendations || []
    const nextStart = current.length
    try {
      const more = await searchBooks(recommendationsQuery || 'kids books', {
        maxResults: LOAD_MORE_SIZE,
        startIndex: nextStart,
      })
      if (more && more.length > 0) {
        const seen = new Set(current.map((b) => b.id))
        const newBooks = more.filter((b) => !seen.has(b.id))
        const combined = [...(current || []), ...newBooks]
        const prefs = getStoredPreferences()
        setRecommendations(applyPreferencesToResults(combined, prefs.likedBooks, prefs.dislikedBooks))
      }
    } catch (err) {
      // Only use API; no static fallback
    }
  }

  async function handleAuthorSeriesSearch(e) {
    e.preventDefault()
    const query = authorSeriesInput.trim()
    if (!query) return
    setAuthorSeriesLoading(true)
    setAuthorSeriesSearched(true)
    setAuthorSeriesSeriesBooks([])
    setAuthorSeriesAuthorBooks([])
    setAuthorSeriesQuery(query)
    setAuthorSeriesAuthorName('')
    try {
      const initialBooks = await searchBooks(query, { maxResults: 5 })
      const authorName = initialBooks.length > 0 ? initialBooks[0].author : ''
      setAuthorSeriesAuthorName(authorName)
      const [seriesBooks, authorBooks] = await Promise.all([
        searchBooks(query, { maxResults: AUTHOR_SERIES_PAGE_SIZE }),
        authorName ? searchBooksByAuthor(authorName, AUTHOR_SERIES_PAGE_SIZE, 0) : Promise.resolve([]),
      ])
      const sortedSeries = [...seriesBooks].sort((a, b) => {
        const da = (a.publishedDate || '').replace(/-/g, '')
        const db = (b.publishedDate || '').replace(/-/g, '')
        return (db || '').localeCompare(da || '')
      })
      setAuthorSeriesSeriesBooks(sortedSeries)
      setAuthorSeriesAuthorBooks(authorBooks.filter((b) => !seriesBooks.some((s) => s.id === b.id)).slice(0, AUTHOR_SERIES_PAGE_SIZE))
    } catch (err) {
      setAuthorSeriesSeriesBooks([])
      setAuthorSeriesAuthorBooks([])
    } finally {
      setAuthorSeriesLoading(false)
    }
  }

  async function handleAuthorSeriesShowMoreSeries() {
    setAuthorSeriesSeriesLoadingMore(true)
    try {
      const more = await searchBooks(authorSeriesQuery, {
        maxResults: AUTHOR_SERIES_PAGE_SIZE,
        startIndex: authorSeriesSeriesBooks.length,
      })
      const seen = new Set(authorSeriesSeriesBooks.map((b) => b.id))
      const newBooks = more.filter((b) => !seen.has(b.id))
      setAuthorSeriesSeriesBooks((prev) => [...prev, ...newBooks].sort((a, b) => {
        const da = (a.publishedDate || '').replace(/-/g, '')
        const db = (b.publishedDate || '').replace(/-/g, '')
        return (db || '').localeCompare(da || '')
      }))
    } finally {
      setAuthorSeriesSeriesLoadingMore(false)
    }
  }

  async function handleAuthorSeriesShowMoreAuthor() {
    setAuthorSeriesAuthorLoadingMore(true)
    try {
      const more = await searchBooksByAuthor(
        authorSeriesAuthorName,
        AUTHOR_SERIES_PAGE_SIZE,
        authorSeriesAuthorBooks.length
      )
      const seen = new Set(authorSeriesAuthorBooks.map((b) => b.id))
      const newBooks = more.filter((b) => !seen.has(b.id))
      setAuthorSeriesAuthorBooks((prev) => [...prev, ...newBooks])
    } finally {
      setAuthorSeriesAuthorLoadingMore(false)
    }
  }

  function handleFeedback(book, type) {
    const bookId = book.id
    setFeedbackByBook((prev) => ({ ...prev, [bookId]: type }))
    if (type === 'like') {
      setLikedIds((prev) => (prev.includes(bookId) ? prev : [...prev, bookId]))
      saveLikedBook(book)
      setPreferences(getStoredPreferences())
    }
    if (type === 'dislike') {
      setDislikedIds((prev) => (prev.includes(bookId) ? prev : [...prev, bookId]))
      saveDislikedBook(book)
      setPreferences(getStoredPreferences())
    }
    if (type === 'read') setReadIds((prev) => (prev.includes(bookId) ? prev : [...prev, bookId]))
  }

  function handleResetPreferences() {
    resetPreferences()
    setPreferences({ likedBooks: [], dislikedBooks: [] })
    setLikedIds([])
    setDislikedIds([])
    setFeedbackByBook((prev) => {
      const next = { ...prev }
      Object.keys(next).forEach((id) => {
        if (next[id] === 'like' || next[id] === 'dislike') delete next[id]
      })
      return next
    })
  }

  function toggleWantToRead(book) {
    const entry = { id: book.id, title: book.title, author: book.author, thumbnail: book.thumbnail }
    setWantToReadList((prev) =>
      prev.some((b) => b.id === book.id) ? prev.filter((b) => b.id !== book.id) : [...prev, entry]
    )
  }

  const wantToReadBooks = wantToReadList
  function openPreview(book) {
    setPreviewBook(book)
  }

  return (
    <div className="app-layout">
      <nav className="nav-panel">
        <div className="nav-inner">
          <h2 className="nav-title">Menu</h2>
          <button
            type="button"
            className={`nav-link ${view === 'recommendations' ? 'nav-link-active' : ''}`}
            onClick={() => setView('recommendations')}
          >
            📚 Book Recommendations
          </button>
          <button
            type="button"
            className={`nav-link ${view === 'authorSeries' ? 'nav-link-active' : ''}`}
            onClick={() => setView('authorSeries')}
          >
            📖 More by This Author/Series
          </button>
        </div>
      </nav>

      <main className="app">
      {view === 'recommendations' && (
        <>
          <header className="header">
            <h1 className="title">Find Your Next Favorite Book!</h1>
            <p className="subtitle">Tell us what you love, and we'll suggest awesome reads.</p>
          </header>

          <form className="form" onSubmit={handleSubmit}>
            <label className="label">
              What are your favorite books? <span className="label-hint">(separate with commas)</span>
            </label>
            <input
              type="text"
              className="input"
              placeholder="e.g. Harry Potter, Wonder, Percy Jackson..."
              value={favoriteBook}
              onChange={(e) => setFavoriteBook(e.target.value)}
            />
            <label className="label">
              Who are your favorite authors? <span className="label-hint">(separate with commas)</span>
            </label>
            <input
              type="text"
              className="input"
              placeholder="e.g. J.K. Rowling, Rick Riordan, R.J. Palacio..."
              value={favoriteAuthor}
              onChange={(e) => setFavoriteAuthor(e.target.value)}
            />
            <button type="submit" className="button">
              Find Books!
            </button>
          </form>

          {(recommendationsLoading || (hasSearched && recommendations)) && (
            <section className="results">
              {recommendationsLoading ? (
                <p className="loading-msg">Finding great books for you…</p>
              ) : (
                <>
                  <h2 className="results-title">Here are {recommendations.length} books you might love!</h2>
                  {showAgeWarning && (
                    <p className="results-age-warning">Some results may not be age-appropriate. We couldn&apos;t filter this search.</p>
                  )}
                  <div className="book-list">
                    {recommendations.map((book) => {
                      const feedback = feedbackByBook[book.id]
                      const ourPick = isBookRecommendedByUs(book)
                      return (
                        <article key={book.id} className="book-card">
                          {ourPick && <span className="book-badge-our-pick">★ Our pick</span>}
                          {book.thumbnail && (
                            <div className="book-card-cover">
                              <img src={book.thumbnail.replace(/^http:/, 'https:')} alt="" />
                            </div>
                          )}
                          <div className="book-card-body">
                            <h3 className="book-title">{book.title}</h3>
                            <p className="book-author">by {book.author}</p>
                            {book.age && (
                              <span className="book-age-badge book-age-badge--has">{book.age}</span>
                            )}
                            {book.publishedDate && (
                              <span className="book-published">Published: {book.publishedDate}</span>
                            )}
                            {book.description && (
                              <p className="book-description">
                                {book.description.length > 300 ? `${book.description.slice(0, 300)}…` : book.description}
                              </p>
                            )}
                            <div className="book-actions">
                              <button
                                type="button"
                                className="action-btn action-btn-like"
                                onClick={() => handleFeedback(book, 'like')}
                                disabled={!!feedback}
                                title="I like this!"
                              >
                                👍 I like this!
                              </button>
                              <button
                                type="button"
                                className="action-btn action-btn-dislike"
                                onClick={() => handleFeedback(book, 'dislike')}
                                disabled={!!feedback}
                                title="Not for me"
                              >
                                👎 Not for me
                              </button>
                              <button
                                type="button"
                                className="action-btn action-btn-read"
                                onClick={() => handleFeedback(book, 'read')}
                                disabled={!!feedback}
                                title="I already read it"
                              >
                                ✓ I already read it
                              </button>
                              <button
                                type="button"
                                className="action-btn action-btn-want"
                                onClick={() => toggleWantToRead(book)}
                                title="Want to Read"
                              >
                                📖 Want to Read
                              </button>
                              {(book.sample || book.previewLink) && (
                                <button
                                  type="button"
                                  className="action-btn action-btn-preview"
                                  onClick={() => book.sample ? openPreview(book) : book.previewLink && window.open(book.previewLink, '_blank', 'noopener,noreferrer')}
                                  title="Read Sample"
                                >
                                  📄 Read Sample
                                </button>
                              )}
                            </div>
                            {feedback && (
                              <p className="book-feedback-msg">
                                {feedback === 'like' && "✓ Got it! We'll recommend more like this"}
                                {feedback === 'dislike' && "✓ Got it! We'll show you less like this"}
                                {feedback === 'read' && "Awesome! We'll find you new ones next time."}
                              </p>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                  <div className="show-more-wrap">
                    <button type="button" className="button button-show-more" onClick={handleShowMore}>
                      Load More
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          <footer className="footer">
            <p>Happy reading! 📚</p>
          </footer>
        </>
      )}

      {view === 'authorSeries' && (
        <>
          <header className="header">
            <h1 className="title">More by This Author/Series</h1>
            <p className="subtitle">Find other books in the same series and more books by the same author.</p>
          </header>

          <form className="form" onSubmit={handleAuthorSeriesSearch}>
            <label className="label" htmlFor="author-series-input">
              Search for a book or author
            </label>
            <input
              id="author-series-input"
              type="text"
              className="input"
              placeholder="Enter a book or author name..."
              value={authorSeriesInput}
              onChange={(e) => setAuthorSeriesInput(e.target.value)}
            />
            <button type="submit" className="button" disabled={authorSeriesLoading}>
              {authorSeriesLoading ? 'Searching…' : 'Find Series & Author Books'}
            </button>
          </form>

          {(authorSeriesLoading || authorSeriesSearched) && (
            <section className="results author-series-view">
              <section className="results-section more-from-series">
                <h2 className="section-heading">More from This Series</h2>
                {authorSeriesLoading ? (
                  <p className="loading-msg">Loading series…</p>
                ) : authorSeriesSeriesBooks.length > 0 ? (
                  <>
                    <ul className="series-author-list">
                      {authorSeriesSeriesBooks.map((book) => (
                        <li key={book.id} className="series-author-item">
                          {book.thumbnail && (
                            <div className="series-author-cover">
                              <img src={book.thumbnail.replace(/^http:/, 'https:')} alt="" />
                            </div>
                          )}
                          <div className="series-author-info">
                            <span className="series-author-title">{book.title}</span>
                            <span className="series-author-year">
                              {book.publishedDate ? (book.publishedDate.match(/^\d{4}/) || [book.publishedDate])[0] : '—'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="show-more-wrap">
                      <button
                        type="button"
                        className="button button-show-more"
                        onClick={handleAuthorSeriesShowMoreSeries}
                        disabled={authorSeriesSeriesLoadingMore}
                      >
                        {authorSeriesSeriesLoadingMore ? 'Loading…' : 'Show More'}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="empty-state-msg">No books in this series found. Try another search!</p>
                )}
              </section>

              <section className="results-section more-by-author">
                <h2 className="section-heading">
                  More by This Author{authorSeriesAuthorName ? ` (${authorSeriesAuthorName})` : ''}
                </h2>
                {authorSeriesLoading ? (
                  <p className="loading-msg">Loading author books…</p>
                ) : authorSeriesAuthorBooks.length > 0 ? (
                  <>
                    <ul className="series-author-list">
                      {authorSeriesAuthorBooks.map((book) => (
                        <li key={book.id} className="series-author-item">
                          {book.thumbnail && (
                            <div className="series-author-cover">
                              <img src={book.thumbnail.replace(/^http:/, 'https:')} alt="" />
                            </div>
                          )}
                          <div className="series-author-info">
                            <span className="series-author-title">{book.title}</span>
                            <span className="series-author-year">
                              {book.publishedDate ? (book.publishedDate.match(/^\d{4}/) || [book.publishedDate])[0] : '—'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="show-more-wrap">
                      <button
                        type="button"
                        className="button button-show-more"
                        onClick={handleAuthorSeriesShowMoreAuthor}
                        disabled={authorSeriesAuthorLoadingMore}
                      >
                        {authorSeriesAuthorLoadingMore ? 'Loading…' : 'Show More'}
                      </button>
                    </div>
                  </>
                ) : authorSeriesSearched && !authorSeriesLoading ? (
                  <p className="empty-state-msg">No other books by this author found.</p>
                ) : null}
              </section>
            </section>
          )}

          <footer className="footer">
            <p>Happy reading! 📚</p>
          </footer>
        </>
      )}

    </main>

      <aside className="sidebar">
        <div className="sidebar-inner">
          <h2 className="sidebar-title">📚 My Want to Read List</h2>
          {wantToReadBooks.length === 0 ? (
            <p className="sidebar-empty">Save books here with &quot;Want to Read&quot;!</p>
          ) : (
            <ul className="want-to-read-list">
              {wantToReadBooks.map((book) => (
                <li key={book.id} className="want-to-read-item">
                  {book.thumbnail && (
                    <div className="want-to-read-cover">
                      <img src={book.thumbnail.replace(/^http:/, 'https:')} alt="" />
                    </div>
                  )}
                  <div className="want-to-read-info">
                    <span className="want-to-read-title">{book.title}</span>
                    <span className="want-to-read-author">by {book.author}</span>
                  </div>
                  <div className="want-to-read-actions">
                    <div className="want-to-read-buttons">
                      <a
                        href={getAmazonSearchUrl(book.title, book.author)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sidebar-amazon-btn"
                      >
                        Buy on Amazon
                      </a>
                      <a
                        href={LIBBY_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sidebar-libby-btn"
                      >
                        📚 Find at Library
                      </a>
                    </div>
                    <button
                      type="button"
                      className="sidebar-remove"
                      onClick={() => toggleWantToRead(book)}
                      title="Remove from list"
                      aria-label="Remove from list"
                    >
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="sidebar-reset-wrap">
            <button
              type="button"
              className="sidebar-reset-btn"
              onClick={handleResetPreferences}
              title="Clear liked/disliked preferences"
            >
              Reset my preferences
            </button>
          </div>
        </div>
      </aside>

      {previewBook && (
        <div className="preview-overlay" onClick={() => setPreviewBook(null)} role="dialog" aria-modal="true" aria-label="Book sample">
          <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="preview-header">
              <h3 className="preview-title">{previewBook.title}</h3>
              <p className="preview-author">by {previewBook.author}</p>
              <button
                type="button"
                className="preview-close"
                onClick={() => setPreviewBook(null)}
                aria-label="Close preview"
              >
                ✕
              </button>
            </div>
            <div className="preview-body">
              <p className="preview-label">Sample — Look Inside</p>
              {previewBook.sample ? (
                <div className="preview-text">{previewBook.sample}</div>
              ) : previewBook.previewLink ? (
                <p className="preview-text">
                  <a href={previewBook.previewLink} target="_blank" rel="noopener noreferrer">
                    View sample on Google Books →
                  </a>
                </p>
              ) : (
                <p className="preview-text">No preview available.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
