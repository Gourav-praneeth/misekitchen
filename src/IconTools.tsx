import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import Modal from './Modal'
import { Catalog, artUrl, safeArt } from './dishArt'

type RequestRow = { label: string; requests: number; draft: string | null; state: string; updated_at: string }
const Access = createContext({ signed: false, admin: false, refresh: () => {} })
export function IconProvider({ user, children }: { user?: string; children: ReactNode }) {
  const [admin, setAdmin] = useState(false)
  const [version, setVersion] = useState(0)
  const [icons, setIcons] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!user || !supabase) return
    let active = true
    void supabase.rpc('mise_icon_admin').then(({ data }) => {
      if (active) setAdmin(data === true)
    })
    void supabase
      .from('dish_art')
      .select('label,svg')
      .then(({ data }) => {
        if (active && data)
          setIcons(Object.fromEntries(data.filter((r) => safeArt(r.svg)).map((r) => [r.label, r.svg])))
      })
    return () => {
      active = false
    }
  }, [user, version])
  return (
    <Access.Provider value={{ signed: !!user, admin, refresh: () => setVersion((v) => v + 1) }}>
      <Catalog.Provider value={icons}>{children}</Catalog.Provider>
    </Access.Provider>
  )
}

export function SuggestIcon({ name = '' }: { name?: string }) {
  const { signed } = useContext(Access)
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState(name)
  if (!signed) return null
  return (
    <>
      <button
        type="button"
        className="dish-link"
        onClick={() => {
          setLabel(name)
          setOpen(true)
          setMessage('')
        }}
      >
        Suggest icon
      </button>
      {open && (
        <Modal label="Suggest a dish icon" onDismiss={() => setOpen(false)}>
          <form
            className="modal dish-dialog"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!supabase || !label.trim()) return
              const { error } = await supabase.rpc('suggest_dish', { dish: label.trim() })
              setMessage(error ? 'Could not send. Try again later.' : 'Suggestion sent. Thank you!')
            }}
          >
            <h2>Suggest an illustration</h2>
            <p>Share only a dish name for the public catalog. Remove personal details before sending.</p>
            <label>
              Dish name
              <input
                data-initial-focus
                required
                maxLength={70}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <div role="status">{message}</div>
            <button className="primary-button" disabled={!label.trim() || message.startsWith('Suggestion sent')}>
              Send suggestion
            </button>
            <button type="button" className="dish-link" onClick={() => setOpen(false)}>
              Close
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}

function Review({ close }: { close: () => void }) {
  const { refresh } = useContext(Access)
  const [items, setItems] = useState<RequestRow[]>([])
  const [row, select] = useState<RequestRow>()
  const [svg, setSvg] = useState('')
  const [message, setMessage] = useState('Loading requests…')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    void supabase
      ?.from('dish_requests')
      .select('*')
      .order('requests', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return
        setItems(data || [])
        setMessage(error ? 'Could not load requests.' : data?.length ? '' : 'No requests yet.')
      })
    return () => {
      active = false
    }
  }, [version])
  async function review(action: string) {
    if (!row || !supabase) return
    const { error } = await supabase.rpc('review_dish', {
      dish: row.label,
      decision: action,
      art: svg,
      expected: row.updated_at,
    })
    if (error) {
      setMessage('Could not save. Reopen the queue and check for changes.')
      return
    }
    select(undefined)
    setVersion((v) => v + 1)
    refresh()
  }
  const valid = safeArt(svg)
  return (
    <Modal label="Icon review" onDismiss={close}>
      <section className="modal dish-dialog">
        <div className="modal-head">
          <h2>Icon requests</h2>
          <button className="dish-link" onClick={close}>
            Close
          </button>
        </div>
        <p role="status">{message}</p>
        {row ? (
          <>
            <h3>
              {row.label} · {row.requests} requests
            </h3>
            <label>
              SVG artwork
              <textarea rows={6} value={svg} maxLength={32000} onChange={(e) => setSvg(e.target.value)} />
            </label>
            {valid ? (
              <div>
                <img width="96" height="96" src={artUrl(svg)} alt="Draft" />
                <img width="36" height="36" src={artUrl(svg)} alt="Actual size" />
              </div>
            ) : (
              <p>Paste a plain SVG using paths, shapes and hex colors.</p>
            )}
            <div className="meal-actions">
              <button disabled={!valid || row.draft === svg} onClick={() => review('draft')}>
                Save draft
              </button>
              <button
                disabled={!valid || row.draft !== svg || row.state !== 'draft'}
                onClick={() => review('approved')}
              >
                Approve and publish
              </button>
              <button onClick={() => review('rejected')}>Reject</button>
              <button onClick={() => select(undefined)}>Back</button>
            </div>
          </>
        ) : (
          items.map((i) => (
            <button
              className="dish-row"
              key={i.label}
              onClick={() => {
                select(i)
                setSvg(i.draft || '')
              }}
            >
              {i.label} · {i.requests} · {i.state}
            </button>
          ))
        )}
      </section>
    </Modal>
  )
}
export function IconTools() {
  const { admin } = useContext(Access)
  const [open, setOpen] = useState(false)
  return (
    <>
      <SuggestIcon />
      {admin && (
        <button className="dish-link" onClick={() => setOpen(true)}>
          Review icons
        </button>
      )}
      {admin && open && <Review close={() => setOpen(false)} />}
    </>
  )
}
